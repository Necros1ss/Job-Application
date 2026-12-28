import crypto from "crypto";
import express from "express";
import { authorize, requireAuth } from "../middlewares/auth.js";
import {
  addNotificationClient,
  removeNotificationClient,
} from "../utils/notificationBroadcast.js";

const router = express.Router();
const anyAuthenticatedRole = authorize("admin", "hr_manager", "recruiter", "interviewer", "candidate");

const SSE_TICKET_TTL_MS = 30 * 1000;
// shortcut: single-instance in-memory SSE ticket store, move to Redis when scaling horizontally
const sseTickets = new Map();

const purgeExpiredTickets = () => {
  const now = Date.now();
  for (const [ticket, entry] of sseTickets.entries()) {
    if (entry.expiresAt <= now) {
      sseTickets.delete(ticket);
    }
  }
};

router.post("/ticket", requireAuth, anyAuthenticatedRole, (req, res) => {
  purgeExpiredTickets();
  const ticket = crypto.randomBytes(32).toString("hex");
  sseTickets.set(ticket, {
    userId: req.user.id,
    expiresAt: Date.now() + SSE_TICKET_TTL_MS,
  });

  return res.status(201).json({ ticket, expiresInSeconds: SSE_TICKET_TTL_MS / 1000 });
});

router.get("/stream", (req, res) => {
  purgeExpiredTickets();
  const ticket = typeof req.query.ticket === "string" ? req.query.ticket.trim() : "";
  const entry = ticket ? sseTickets.get(ticket) : null;
  if (ticket) {
    sseTickets.delete(ticket);
  }

  if (!entry || entry.expiresAt <= Date.now()) {
    return res.status(401).json({ success: false, message: "Invalid or expired SSE ticket" });
  }

  const added = addNotificationClient(entry.userId, res);
  if (!added) {
    return res.status(429).json({ success: false, message: "Too many active notification connections" });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  req.socket?.setTimeout?.(0);

  let cleaned = false;
  let heartbeatId;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(heartbeatId);
    removeNotificationClient(entry.userId, res);
    if (!res.writableEnded) {
      res.end();
    }
  };

  try {
    res.write("event: connected\n");
    res.write(`data: ${JSON.stringify({ userId: entry.userId, connectedAt: new Date().toISOString() })}\n\n`);
  } catch {
    cleanup();
    return;
  }

  heartbeatId = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      cleanup();
      return;
    }
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    } catch {
      cleanup();
    }
  }, 30000);

  req.on("close", cleanup);
});

export default router;

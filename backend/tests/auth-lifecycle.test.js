import crypto from "crypto";
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";

const { sendEmailMock } = vi.hoisted(() => ({
  sendEmailMock: vi.fn().mockResolvedValue({}),
}));
vi.mock("../src/utils/mailer.js", () => ({
  sendEmail: sendEmailMock,
}));

import { app } from "../src/server.js";
import { pool } from "../src/config/db.js";

process.env.JWT_SECRET ||= "test_jwt_access_secret";
process.env.JWT_REFRESH_SECRET ||= "test_jwt_refresh_secret";

const sha256 = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");

const extractCookie = (setCookieHeader = [], name = "refresh_token") => {
  const line = setCookieHeader.find((entry) => entry.startsWith(`${name}=`));
  if (!line) return null;
  const pair = line.split(";")[0];
  return { rawLine: line, value: decodeURIComponent(pair.slice(name.length + 1)) };
};

describe("Auth Lifecycle & Token Security Integration Tests", () => {
  const createdUserIds = [];

  const createCandidate = async (password = "Password123!") => {
    const email = `auth_${crypto.randomUUID().slice(0, 8)}@test.com`;
    const res = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Auth User", email, password, role: "candidate" });
    expect(res.status).toBe(201);
    createdUserIds.push(res.body.user.id);
    return { user: res.body.user, email, password, accessToken: res.body.accessToken, cookies: res.headers["set-cookie"] };
  };

  beforeEach(() => {
    sendEmailMock.mockClear();
  });

  beforeAll(async () => {
    await pool.query("SELECT 1");
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::bigint[])", [createdUserIds]);
    }
    await pool.end();
  });

  it("1. Login sets httpOnly cookie (Path=/api/auth) and stores SHA-256 hash in refresh_tokens", async () => {
    const { user, email, password } = await createCandidate();
    const res = await request(app).post("/api/auth/login").send({ email, password });

    expect(res.status).toBe(200);
    const cookie = extractCookie(res.headers["set-cookie"]);
    expect(cookie).not.toBeNull();
    expect(cookie.rawLine).toMatch(/HttpOnly/i);
    expect(cookie.rawLine).toMatch(/Path=\/api\/auth/i);

    const dbRes = await pool.query("SELECT token_hash, revoked_at FROM refresh_tokens WHERE token_hash = $1", [
      sha256(cookie.value),
    ]);
    expect(dbRes.rows.length).toBe(1);
    expect(dbRes.rows[0].token_hash).not.toBe(cookie.value);
    expect(dbRes.rows[0].revoked_at).toBeNull();

    const rawCheck = await pool.query("SELECT id FROM refresh_tokens WHERE user_id = $1 AND token_hash = $2", [
      user.id,
      cookie.value,
    ]);
    expect(rawCheck.rows.length).toBe(0);
  });

  it("2. Refresh rotates token: old token revoked and replay returns 401", async () => {
    const { cookies } = await createCandidate();
    const oldCookie = extractCookie(cookies);

    const refreshRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${encodeURIComponent(oldCookie.value)}`);

    expect(refreshRes.status).toBe(200);
    const newCookie = extractCookie(refreshRes.headers["set-cookie"]);
    expect(newCookie.value).not.toBe(oldCookie.value);

    const replayRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${encodeURIComponent(oldCookie.value)}`);
    expect(replayRes.status).toBe(401);

    const nextRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${encodeURIComponent(newCookie.value)}`);
    expect(nextRes.status).toBe(200);
  });

  it("3. Logout revokes refresh token in DB", async () => {
    const { cookies } = await createCandidate();
    const cookie = extractCookie(cookies);

    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `refresh_token=${encodeURIComponent(cookie.value)}`);
    expect(logoutRes.status).toBe(200);

    const refreshAfterLogout = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${encodeURIComponent(cookie.value)}`);
    expect(refreshAfterLogout.status).toBe(401);
  });

  it("4. Change password rejects empty/short password with 400 and revokes refresh tokens on success", async () => {
    const { accessToken, password, cookies } = await createCandidate();
    const cookie = extractCookie(cookies);

    const badRes = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ currentPassword: password, newPassword: "" });
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ currentPassword: password, newPassword: "NewStrongPassword123!" });
    expect(okRes.status).toBe(200);

    const refreshAfterChange = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${encodeURIComponent(cookie.value)}`);
    expect(refreshAfterChange.status).toBe(401);
  });

  it("5. Locked and deleted users are blocked (403) from refreshing tokens", async () => {
    const lockedUser = await createCandidate();
    const lockedCookie = extractCookie(lockedUser.cookies);
    await pool.query("UPDATE users SET is_locked = true WHERE id = $1", [lockedUser.user.id]);

    const lockedRefresh = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${encodeURIComponent(lockedCookie.value)}`);
    expect(lockedRefresh.status).toBe(403);

    const deletedUser = await createCandidate();
    const deletedCookie = extractCookie(deletedUser.cookies);
    await pool.query("UPDATE users SET is_deleted = true WHERE id = $1", [deletedUser.user.id]);

    const deletedRefresh = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${encodeURIComponent(deletedCookie.value)}`);
    expect(deletedRefresh.status).toBe(403);
  });

  it("6. Forgot/reset password stores SHA-256 hash and allows single use only", async () => {
    const { user, email } = await createCandidate();

    const forgotRes = await request(app).post("/api/auth/forgot-password").send({ email });
    expect(forgotRes.status).toBe(200);
    expect(sendEmailMock).toHaveBeenCalledTimes(1);

    const htmlBody = sendEmailMock.mock.calls[0][2];
    const match = htmlBody.match(/token=([a-f0-9]+)/);
    expect(match).not.toBeNull();
    const rawToken = match[1];

    const dbRow = await pool.query("SELECT token, used FROM password_reset_tokens WHERE user_id = $1", [user.id]);
    expect(dbRow.rows.length).toBe(1);
    expect(dbRow.rows[0].token).toBe(sha256(rawToken));
    expect(dbRow.rows[0].token).not.toBe(rawToken);
    expect(dbRow.rows[0].used).toBe(false);

    const firstReset = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: rawToken, newPassword: "ResetPassword123!" });
    expect(firstReset.status).toBe(200);

    const secondReset = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: rawToken, newPassword: "AnotherPassword123!" });
    expect(secondReset.status).toBe(400);
  });

  it("7. Malformed Cookie header on /refresh returns 400 instead of 500", async () => {
    const res = await request(app).post("/api/auth/refresh").set("Cookie", "refresh_token=%E0%A4%A");
    expect(res.status).toBe(400);
  });
});

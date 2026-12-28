import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import { USER_ROLES } from "../constants/roles.js";
import { errorResponse } from "../utils/apiResponse.js";

const getUserById = async (id) => {
  const result = await pool.query(
    `SELECT id, role, login_name, is_locked, is_deleted
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [id]
  );

  return result.rows[0] || null;
};

export const requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json(errorResponse("Unauthorized"));
  }

  const token = authHeader.slice(7);

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json(errorResponse("Invalid or expired token"));
  }

  try {
    const user = await getUserById(payload.id);

    if (!user) {
      return res.status(401).json(errorResponse("Invalid or expired token"));
    }

    if (user.is_deleted) {
      return res.status(403).json(errorResponse("Account has been removed"));
    }

    if (user.is_locked) {
      return res.status(403).json(errorResponse("Account is locked"));
    }

    req.user = {
      id: user.id,
      role: user.role,
      email: payload.email,
      name: payload.name,
      loginName: user.login_name,
    };

    return next();
  } catch (error) {
    return next(error);
  }
};

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json(errorResponse("Unauthorized"));
  }

  if (req.user.role === USER_ROLES.ADMIN) {
    return next();
  }

  if (!roles.includes(req.user.role)) {
    return res.status(403).json(errorResponse("Forbidden"));
  }

  return next();
};

export const authorize = requireRole;

export const requireAdmin = requireRole(USER_ROLES.ADMIN);
export const requireRecruiter = requireRole(USER_ROLES.RECRUITER);
export const requireCandidate = requireRole(USER_ROLES.CANDIDATE);
export const requireHrManager = requireRole(USER_ROLES.HR_MANAGER);
export const requireInterviewer = requireRole(USER_ROLES.INTERVIEWER);

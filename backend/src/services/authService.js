import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import { authRepository } from "../repositories/authRepository.js";
import { sendEmail } from "../utils/mailer.js";

const ACCESS_TOKEN_EXPIRES_IN = "15m";
const REFRESH_TOKEN_EXPIRES_IN = "30d";
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

const createHttpError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const createAccessToken = (user) =>
  jwt.sign(
    { id: user.id, role: user.role, email: user.email, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
  );

const createRefreshToken = (user) =>
  jwt.sign(
    { id: user.id, role: user.role, jti: crypto.randomUUID() },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: REFRESH_TOKEN_EXPIRES_IN }
  );

const getRefreshExpiry = () => new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

const mapUser = (row) => ({
  id: row.id,
  role: row.role,
  name:
    row.role === "recruiter"
      ? row.recruiter_name || row.login_name
      : row.role === "hr_manager"
        ? row.hr_manager_name || row.login_name
        : row.role === "interviewer"
          ? row.interviewer_name || row.login_name
          : row.candidate_name || row.login_name,
  email:
    row.role === "recruiter"
      ? row.recruiter_email || row.login_name
      : row.role === "hr_manager"
        ? row.hr_manager_email || row.login_name
        : row.role === "interviewer"
          ? row.interviewer_email || row.login_name
          : row.candidate_email || row.login_name,
});

export const authService = {
  signup: async ({ name, email, password, role }) => {
    const normalizedEmail = email.trim().toLowerCase();
    const displayName = name.trim();

    const ALLOWED_SIGNUP_ROLES = new Set(["candidate", "recruiter"]);
    if (!ALLOWED_SIGNUP_ROLES.has(role)) {
      const error = new Error("Invalid role for registration. Only candidate and recruiter are permitted.");
      error.status = 400;
      throw error;
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      
      const existingUser = await authRepository.findUserByLoginName(normalizedEmail, client);
      if (existingUser) {
        throw new Error("Email is already in use");
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const newUser = await authRepository.createUser(client, normalizedEmail, passwordHash, role);
      
      if (role === "candidate") {
        await authRepository.createCandidateProfile(client, newUser.id, displayName, normalizedEmail);
      } else if (role === "recruiter") {
        await authRepository.createRecruiterProfile(client, newUser.id, displayName, normalizedEmail);
      }

      const user = { id: newUser.id, role, name: displayName, email: normalizedEmail };
      const refreshToken = createRefreshToken(user);
      await authRepository.createRefreshToken(newUser.id, hashToken(refreshToken), getRefreshExpiry(), client);

      await client.query("COMMIT");
      
      return {
        accessToken: createAccessToken(user),
        refreshToken,
        user,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  login: async ({ email, password }) => {
    const loginName = email.trim().toLowerCase();
    const row = await authRepository.findUserByLoginName(loginName);

    if (!row) throw new Error("Invalid email or password");
    
    const isValidPassword = await bcrypt.compare(password, row.password_hash);
    if (!isValidPassword) throw new Error("Invalid email or password");

    if (row.is_deleted) throw new Error("Account has been removed");
    if (row.is_locked) throw new Error("Account is locked");

    const user = mapUser(row);
    const refreshToken = createRefreshToken(user);
    await authRepository.createRefreshToken(user.id, hashToken(refreshToken), getRefreshExpiry());

    return {
      accessToken: createAccessToken(user),
      refreshToken,
      user,
    };
  },

  refresh: async (refreshToken) => {
    if (!refreshToken) throw createHttpError(401, "Session expired");

    let payload;
    try {
      payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
      throw createHttpError(401, "Session expired");
    }

    const tokenHash = hashToken(refreshToken);
    const client = await pool.connect();
    let committed = false;
    try {
      await client.query("BEGIN");

      const stored = await authRepository.findRefreshTokenForUpdate(tokenHash, client);
      if (
        !stored ||
        stored.revoked_at ||
        new Date(stored.expires_at) <= new Date() ||
        Number(stored.user_id) !== Number(payload.id)
      ) {
        throw createHttpError(401, "Session expired");
      }

      const profile = await authRepository.findUserById(payload.id, client);
      if (!profile) {
        await authRepository.revokeRefreshTokenById(stored.id, client);
        await client.query("COMMIT");
        committed = true;
        throw createHttpError(401, "Session expired");
      }

      if (profile.is_deleted) {
        await authRepository.revokeRefreshTokenById(stored.id, client);
        await client.query("COMMIT");
        committed = true;
        throw createHttpError(403, "Account has been removed");
      }

      if (profile.is_locked) {
        await authRepository.revokeRefreshTokenById(stored.id, client);
        await client.query("COMMIT");
        committed = true;
        throw createHttpError(403, "Account is locked");
      }

      const user = mapUser(profile);
      const newRefreshToken = createRefreshToken(user);
      await authRepository.revokeRefreshTokenById(stored.id, client);
      await authRepository.createRefreshToken(user.id, hashToken(newRefreshToken), getRefreshExpiry(), client);

      await client.query("COMMIT");
      committed = true;

      return {
        accessToken: createAccessToken(user),
        refreshToken: newRefreshToken,
        user,
      };
    } catch (error) {
      if (!committed) {
        await client.query("ROLLBACK").catch(() => {});
      }
      throw error;
    } finally {
      client.release();
    }
  },

  logout: async (refreshToken) => {
    if (!refreshToken) return;
    await authRepository.revokeRefreshTokenByHash(hashToken(refreshToken));
  },

  forgotPassword: async (email) => {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail) return;

    const row = await authRepository.findUserByLoginName(normalizedEmail);
    if (!row) return;

    const user = mapUser(row);
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await authRepository.createPasswordResetToken(user.id, hashToken(token), expiresAt);

    const rawClientUrl = process.env.CLIENT_URL || process.env.CLIENT_ORIGIN || "http://localhost:5173";
    const clientUrl = rawClientUrl.split(",").map((s) => s.trim()).find(Boolean) || "http://localhost:5173";
    const resetLink = `${clientUrl.replace(/\/$/, "")}/reset-password?token=${token}`;

    await sendEmail(
      user.email,
      "Reset your password",
      `
        <p>You requested a password reset for your Job Application Management account.</p>
        <p>Click the link below to set a new password. This link expires in 1 hour.</p>
        <p><a href="${resetLink}">${resetLink}</a></p>
        <p>If you did not request this, you can safely ignore this email.</p>
      `
    );
  },

  resetPassword: async (token, newPassword) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      
      const resetToken = await authRepository.findValidResetToken(hashToken(token), client);
      if (!resetToken) {
        throw new Error("Invalid or expired reset token");
      }

      const passwordHash = await bcrypt.hash(newPassword, 10);
      await authRepository.updatePassword(resetToken.user_id, passwordHash, client);
      await authRepository.markTokenAsUsed(resetToken.id, client);
      await authRepository.revokeAllRefreshTokensForUser(resetToken.user_id, client);

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  changePassword: async (userId, currentPassword, newPassword) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const row = await authRepository.findUserById(userId, client);
      if (!row) throw new Error("User not found");

      const isCurrentPasswordValid = await bcrypt.compare(currentPassword, row.password_hash);
      if (!isCurrentPasswordValid) throw new Error("Current password is incorrect");

      const passwordHash = await bcrypt.hash(newPassword, 10);
      await authRepository.updatePassword(userId, passwordHash, client);
      await authRepository.revokeAllRefreshTokensForUser(userId, client);

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },
};

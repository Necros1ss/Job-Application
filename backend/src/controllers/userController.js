import { userService } from "../services/userService.js";
import { clearRefreshCookie } from "./authController.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { promises as fsPromises } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROFILE_UPLOAD_DIR = path.resolve(__dirname, "../../uploads/profile");

const verifyImageMagicBytes = async (filePath, originalName) => {
  const ext = path.extname(originalName || "").toLowerCase();
  let handle;
  try {
    handle = await fsPromises.open(filePath, "r");
    const buffer = Buffer.alloc(12);
    const { bytesRead } = await handle.read(buffer, 0, 12, 0);
    const matches =
      ((ext === ".jpg" || ext === ".jpeg") && bytesRead >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
      (ext === ".png" && bytesRead >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) ||
      (ext === ".gif" && bytesRead >= 4 && buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) ||
      (ext === ".webp" && bytesRead >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP");

    if (!matches) {
      const error = new Error("Uploaded file content does not match its declared image format");
      error.status = 400;
      throw error;
    }
  } finally {
    await handle?.close();
  }
};

const cleanupFile = async (filePath) => {
  if (!filePath) return;
  try {
    await fsPromises.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
};

const resolveProfileMediaPath = (fileName) => {
  if (!fileName || path.basename(fileName) !== fileName) return null;
  const resolvedPath = path.resolve(PROFILE_UPLOAD_DIR, fileName);
  const uploadRoot = `${PROFILE_UPLOAD_DIR}${path.sep}`;
  return resolvedPath.startsWith(uploadRoot) ? resolvedPath : null;
};

export const getMe = asyncHandler(async (req, res) => {
  const profile = await userService.getProfile(req.user.id).catch(error => {
    if (error.message === "User not found") error.status = 404;
    throw error;
  });
  return res.json(profile);
});

export const getAvatar = asyncHandler(async (req, res) => {
  const profile = await userService.getProfile(req.user.id);
  const fileName = profile.role === "recruiter" ? profile.logoFileName : profile.avatarFileName;
  const filePath = resolveProfileMediaPath(fileName);

  if (!filePath) {
    const error = new Error("Profile image not found");
    error.status = 404;
    throw error;
  }

  await fsPromises.access(filePath).catch(() => {
    const error = new Error("Profile image not found");
    error.status = 404;
    throw error;
  });
  return res.sendFile(filePath);
});

export const updateAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    const error = new Error("Avatar image is required");
    error.status = 400;
    throw error;
  }

  try {
    await verifyImageMagicBytes(req.file.path, req.file.originalname);
    const { profile, oldFileName } = await userService.uploadAvatar(req.user.id, req.user.role, req.file);
    if (oldFileName && oldFileName !== req.file.filename) {
      await cleanupFile(resolveProfileMediaPath(oldFileName)).catch(() => {});
    }
    return res.json(profile);
  } catch (error) {
    await cleanupFile(req.file.path).catch(() => {});
    throw error;
  }
});

export const updateMe = asyncHandler(async (req, res) => {
  const profile = await userService.updateProfile(req.user.id, req.body).catch(error => {
    if (error.message === "User not found") error.status = 404;
    throw error;
  });
  return res.json(profile);
});

export const updateNotificationPreferences = asyncHandler(async (req, res) => {
  if (!req.body.preferences) {
    const error = new Error("preferences object is required");
    error.status = 400;
    throw error;
  }
  const preferences = await userService.updateNotificationPreferences(req.user.id, req.body.preferences);
  return res.json({ notificationPreferences: preferences });
});

export const deleteMe = asyncHandler(async (req, res) => {
  const existing = await userService.getProfile(req.user.id).catch(() => null);
  const oldFileName = existing?.role === "recruiter" ? existing.logoFileName : existing?.avatarFileName;
  await userService.deleteAccount(req.user.id);
  if (oldFileName) {
    await cleanupFile(resolveProfileMediaPath(oldFileName)).catch(() => {});
  }
  clearRefreshCookie(res);
  return res.status(204).send();
});

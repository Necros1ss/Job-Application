import express from "express";
import { requireAuth, authorize } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";
import { forgotPassword, login, logout, refresh, resetPassword, signup, changePassword } from "../controllers/authController.js";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from "../validators/authValidators.js";

const router = express.Router();

router.post("/signup", validate(signupSchema), signup);
router.post("/login", validate(loginSchema), login);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.post("/forgot-password", validate(forgotPasswordSchema), forgotPassword);
router.post("/reset-password", validate(resetPasswordSchema), resetPassword);

const anyAuthenticatedRole = authorize("admin", "hr_manager", "recruiter", "interviewer", "candidate");

router.post("/change-password", requireAuth, anyAuthenticatedRole, validate(changePasswordSchema), changePassword);

export default router;
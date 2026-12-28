import fs from "fs";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import { pool } from "../config/db.js";
import { applicationRepository } from "../repositories/applicationRepository.js";
import { analyzeApplication } from "./aiScreeningService.js";
import { broadcast } from "../utils/notificationBroadcast.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadRoot = path.resolve(__dirname, "../../uploads/cv");

fs.mkdirSync(uploadRoot, { recursive: true });

const ALLOWED_CV_TYPES = new Map([
  [".pdf", "application/pdf"],
  [".doc", "application/msword"],
  [".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
]);

const CV_MAGIC_BYTES = new Map([
  [".pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
  [".docx", [0x50, 0x4b, 0x03, 0x04]],      // PK..
  [".doc", [0xd0, 0xcf, 0x11, 0xe0]],       // OLE2
]);

const ALLOWED_RECRUITER_TRANSITIONS = {
  applied: new Set(["reviewed", "scheduled_interview", "offer", "rejected"]),
  reviewed: new Set(["scheduled_interview", "offer", "rejected"]),
  scheduled_interview: new Set(["reviewed", "offer", "rejected"]),
  offer: new Set(["rejected"]),
  accepted: new Set(),
  declined: new Set(),
  rejected: new Set(),
};

// shortcut: single-instance in-memory dedup, move to Redis/DB lock when scaling horizontally
const inFlightAiScreenings = new Map();

const createHttpError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

export const verifyCvMagicBytes = async (filePath, originalName) => {
  const ext = path.extname(originalName || "").toLowerCase();
  const expected = CV_MAGIC_BYTES.get(ext);
  if (!expected) {
    throw createHttpError(400, "Only PDF, DOC and DOCX files are allowed");
  }

  let handle;
  try {
    handle = await fs.promises.open(filePath, "r");
    const buffer = Buffer.alloc(expected.length);
    const { bytesRead } = await handle.read(buffer, 0, expected.length, 0);
    if (bytesRead < expected.length || !expected.every((byte, idx) => buffer[idx] === byte)) {
      throw createHttpError(400, "Uploaded file content does not match its declared CV format");
    }
  } finally {
    await handle?.close();
  }
};

export const sanitizeCvFilename = (originalName = "cv.pdf") => {
  let fixed = originalName;
  try {
    fixed = Buffer.from(originalName, "latin1").toString("utf8");
  } catch {
    fixed = originalName;
  }

  const ext = path.extname(fixed) || ".pdf";
  const base = path.basename(fixed, ext);

  const cleanBase = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "") || "cv";

  return `${cleanBase}${ext.toLowerCase()}`;
};

export const getCleanDisplayName = (originalName = "cv.pdf") => {
  try {
    return Buffer.from(originalName, "latin1").toString("utf8");
  } catch {
    return originalName;
  }
};

export const uploadCv = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadRoot),
    filename: (_req, file, cb) => {
      const safeName = sanitizeCvFilename(file.originalname);
      cb(null, `${Date.now()}_${safeName}`);
    },
  }),
  limits: {
    fileSize: (Number(process.env.MAX_FILE_SIZE_MB) || 20) * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const expectedMime = ALLOWED_CV_TYPES.get(ext);
    if (!expectedMime || file.mimetype !== expectedMime) {
      cb(new Error("Only PDF, DOC and DOCX files are allowed"));
      return;
    }
    cb(null, true);
  },
});

export const applicationService = {
  getApplications: async (user) => {
    const rows =
      user.role === "candidate"
        ? await applicationRepository.findByCandidateId(user.id)
        : await applicationRepository.findAll();

    return rows.map((row) => ({
      ...row,
      jobPostId: row.job_post_id,
      jobTitle: row.job_title,
      companyName: row.company_name,
      location: row.location || "",
      applicationDate: row.applied_at,
    }));
  },

  getRecruiterApplications: async (recruiterId, options) => {
    const applications = await applicationRepository.findForRecruiter(recruiterId, options);
    const total = await applicationRepository.countForRecruiter(recruiterId, options.jobPostId);
    
    const formatted = applications.map((row) => ({
      ...row,
      candidateName: row.candidate_name,
      candidateEmail: row.candidate_email,
      candidatePhone: row.candidate_phone,
      jobTitle: row.job_title,
      companyName: row.company_name,
      applicationDate: row.applied_at,
      aiScore: row.ai_score,
      aiRecommendation: row.ai_recommendation,
      aiSummary: row.ai_summary,
      aiStrengths: row.ai_strengths,
      aiWeaknesses: row.ai_weaknesses,
      aiScreenedAt: row.ai_screened_at,
    }));

    return {
      data: formatted,
      total,
      page: options.page,
      limit: options.limit,
      totalPages: Math.ceil(total / options.limit)
    };
  },

  getRecruiterActivity: async (recruiterId) => {
    const rows = await applicationRepository.getRecruiterActivity(recruiterId);
    return rows.map((row) => ({
      ...row,
      applicationId: row.application_id,
      actorUserId: row.actor_user_id,
      eventType: row.event_type,
      candidateName: row.candidate_name,
      jobTitle: row.job_title,
      createdAt: row.created_at,
    }));
  },

  getRecruiterAnalytics: async (recruiterId, dateRange = {}) => {
    const { statusRows, weeklyRows, topJobsRows, avgTimeToHire, interviewsThisWeek } =
      await applicationRepository.getRecruiterAnalytics(recruiterId, dateRange);

    const applicationsByStatus = {
      applied: 0,
      reviewed: 0,
      scheduled_interview: 0,
      offer: 0,
      accepted: 0,
      declined: 0,
      rejected: 0,
    };
    let total = 0;
    for (const row of statusRows) {
      applicationsByStatus[row.status] = Number(row.count || 0);
      total += Number(row.count || 0);
    }

    const accepted = applicationsByStatus.accepted || 0;
    const conversionRate = total > 0 ? Math.round((accepted / total) * 100) : 0;

    return {
      applicationsByStatus,
      applicationsByWeek: weeklyRows.map((row) => ({ week: row.week, count: Number(row.count || 0) })),
      applicationsByJob: topJobsRows.map((row) => ({ id: row.id, title: row.title, count: Number(row.count || 0) })),
      conversionRate,
      avgTimeToHire,
      interviewsThisWeek,
    };
  },

  getApplicationById: async (id) => {
    const application = await applicationRepository.findById(id);
    if (!application) throw new Error("Application not found");
    return application;
  },

  getApplicationForRecruiter: async (id, recruiterId) => {
    const application = await applicationRepository.findByIdForRecruiter(id, recruiterId);
    if (!application) throw new Error("Application not found");

    return {
      ...application,
      candidateId: application.candidate_id,
      candidateName: application.candidate_name,
      candidateEmail: application.candidate_email,
      candidatePhone: application.candidate_phone,
      candidateSkills: application.candidate_skills,
      candidateExperience: application.candidate_experience,
      jobTitle: application.job_title,
      companyName: application.company_name,
      applicationDate: application.applied_at,
      cvFileName: application.cv_file_name,
      cvFilePath: application.cv_file_path,
      aiScore: application.ai_score,
      aiRecommendation: application.ai_recommendation,
      aiSummary: application.ai_summary,
      aiStrengths: application.ai_strengths,
      aiWeaknesses: application.ai_weaknesses,
      aiScreenedAt: application.ai_screened_at,
      notes: await applicationRepository.getNotes(id),
      events: await applicationRepository.getEvents(id),
    };
  },

  applyForJob: async (candidateId, { jobId, jobPostId, coverLetter }, cvFile) => {
    const normalizedJobPostId = jobPostId || jobId;
    const displayName = getCleanDisplayName(cvFile.originalname);

    try {
      await verifyCvMagicBytes(cvFile.path, cvFile.originalname);
    } catch (error) {
      await fs.promises.unlink(cvFile.path).catch(() => {});
      throw error;
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const jobResult = await client.query(
        `SELECT id, status, (deadline IS NOT NULL AND deadline < CURRENT_DATE) AS is_expired
         FROM job_posts
         WHERE id = $1
         LIMIT 1`,
        [normalizedJobPostId]
      );
      const job = jobResult.rows[0];
      if (!job || job.status !== "active") {
        throw createHttpError(404, "Job post not found or no longer active");
      }
      if (job.is_expired) {
        throw createHttpError(409, "This job posting has expired");
      }

      const application = await applicationRepository.create(
        candidateId,
        normalizedJobPostId,
        {
          path: cvFile.path,
          name: displayName,
          mimetype: cvFile.mimetype,
          size: cvFile.size,
        },
        coverLetter,
        client
      );

      await applicationRepository.addEvent(
        application.id,
        candidateId,
        "applied",
        "Job Applied",
        "Candidate submitted a new application",
        {},
        client
      );

      await client.query("COMMIT");
      return application;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      await fs.promises.unlink(cvFile.path).catch(() => {});
      if (error.code === "23505") {
        throw createHttpError(409, "You have already applied for this job");
      }
      throw error;
    } finally {
      client.release();
    }
  },

  update: async (id, user, data) => {
    const isAdmin = user.role === "admin";
    if (!isAdmin) {
      const existing = await applicationRepository.findByIdForCandidate(id, user.id);
      if (!existing) throw new Error("Application not found");
      if (["offer", "accepted"].includes(existing.status)) {
        throw createHttpError(409, "Cannot modify an application with an active or accepted offer");
      }
    }
    const application = await applicationRepository.update(id, user.id, data, isAdmin);
    if (!application) throw new Error("Application not found");
    return application;
  },

  remove: async (id, user) => {
    const isAdmin = user.role === "admin";
    if (!isAdmin) {
      const existing = await applicationRepository.findByIdForCandidate(id, user.id);
      if (!existing) throw new Error("Application not found");
      if (["offer", "accepted"].includes(existing.status)) {
        throw createHttpError(409, "Cannot withdraw an application with an active or accepted offer");
      }
    }
    const removed = await applicationRepository.delete(id, user.id, isAdmin);
    if (!removed) throw new Error("Application not found");
    if (removed.cv_file_path) {
      await fs.promises.unlink(removed.cv_file_path).catch(() => {});
    }
    return true;
  },

  updateStatus: async (id, status, actorId) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const existing = await applicationRepository.findByIdForRecruiter(id, actorId, client, true);
      if (!existing) throw new Error("Application not found");

      if (existing.status !== status && !ALLOWED_RECRUITER_TRANSITIONS[existing.status]?.has(status)) {
        throw createHttpError(409, `Invalid status transition from '${existing.status}' to '${status}'`);
      }

      const application = await applicationRepository.updateStatusForRecruiter(id, actorId, status, client);
      await applicationRepository.addEvent(
        id,
        actorId,
        "status_changed",
        "Status Updated",
        `Application status updated to ${status}`,
        { status },
        client
      );

      await client.query("COMMIT");

      broadcast(existing.candidate_id, "application_status_changed", {
        id: `status-${id}-${Date.now()}`,
        title: "Application status updated",
        message: `Your application for ${existing.job_title} is now ${status.replace(/_/g, " ")}.`,
        applicationId: Number(id),
        status,
        url: "/candidate/applications",
      });

      return application;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  reject: async (id, actorId, { reason, emailBody }) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const existing = await applicationRepository.findByIdForRecruiter(id, actorId, client, true);
      if (!existing) throw new Error("Application not found");

      if (!ALLOWED_RECRUITER_TRANSITIONS[existing.status]?.has("rejected")) {
        throw createHttpError(409, `Cannot reject application in '${existing.status}' status`);
      }

      const application = await applicationRepository.rejectForRecruiter(id, actorId, reason, emailBody, client);

      await applicationRepository.addEvent(
        id,
        actorId,
        "rejected",
        "Application Rejected",
        reason,
        { reason },
        client
      );

      await client.query("COMMIT");

      broadcast(existing.candidate_id, "application_status_changed", {
        id: `rejected-${id}-${Date.now()}`,
        title: "Application update",
        message: `Your application for ${existing.job_title} was not selected.`,
        applicationId: Number(id),
        status: "rejected",
        url: "/candidate/applications",
      });

      return application;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  offer: async (id, actorId, { subject, content } = {}) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const existing = await applicationRepository.findByIdForRecruiter(id, actorId, client, true);
      if (!existing) throw new Error("Application not found");

      if (!["applied", "reviewed", "scheduled_interview"].includes(existing.status)) {
        throw createHttpError(409, `Cannot send offer for application in '${existing.status}' status`);
      }

      const application = await applicationRepository.updateStatusForRecruiter(id, actorId, "offer", client);

      const trimmedSubject = typeof subject === "string" ? subject.trim() : "";
      const trimmedContent = typeof content === "string" ? content.trim() : "";
      if (trimmedSubject && trimmedContent) {
        await client.query(
          `INSERT INTO messages (sender_recruiter_id, receiver_candidate_id, subject, content, job_post_id, application_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [actorId, existing.candidate_id, trimmedSubject, trimmedContent, existing.job_post_id, id]
        );
      }

      await applicationRepository.addEvent(
        id,
        actorId,
        "offer_sent",
        "Offer Sent",
        trimmedSubject || "Recruiter sent an offer to the candidate",
        {},
        client
      );

      await client.query("COMMIT");

      broadcast(existing.candidate_id, "application_status_changed", {
        id: `offer-${id}-${Date.now()}`,
        title: "Offer received",
        message: `You received an offer for ${existing.job_title}.`,
        applicationId: Number(id),
        status: "offer",
        url: "/candidate/applications",
      });

      return application;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  acceptOffer: async (id, actorId) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const application = await applicationRepository.acceptOfferForCandidate(id, actorId, client);
      if (!application) {
        const existing = await applicationRepository.findByIdForCandidate(id, actorId, client);
        if (!existing) throw new Error("Application not found");
        throw createHttpError(409, "Application does not have an active offer");
      }

      await applicationRepository.addEvent(
        id,
        actorId,
        "offer_accepted",
        "Offer Accepted",
        "Candidate accepted the offer",
        {},
        client
      );

      await client.query("COMMIT");
      return application;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  declineOffer: async (id, actorId, reason) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const application = await applicationRepository.declineOfferForCandidate(id, actorId, reason, client);
      if (!application) {
        const existing = await applicationRepository.findByIdForCandidate(id, actorId, client);
        if (!existing) throw new Error("Application not found");
        throw createHttpError(409, "Application does not have an active offer");
      }

      await applicationRepository.addEvent(
        id,
        actorId,
        "offer_declined",
        "Offer Declined",
        reason || "Candidate declined the offer",
        { reason },
        client
      );

      await client.query("COMMIT");
      return application;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  updateRating: async (id, rating, actorId) => {
    const application = await applicationRepository.updateRatingForRecruiter(id, actorId, rating);
    if (!application) throw new Error("Application not found");
    
    await applicationRepository.addEvent(
      id,
      actorId,
      "rating_updated",
      "Rating Updated",
      `Application rating updated to ${rating}`,
      { rating }
    );

    return application;
  },

  getNotes: async (applicationId, recruiterId) => {
    return await applicationRepository.getNotesForRecruiter(applicationId, recruiterId);
  },

  addNote: async (applicationId, recruiterId, note) => {
    const created = await applicationRepository.addNoteForRecruiter(applicationId, recruiterId, note);
    if (!created) throw new Error("Application not found");
    return created;
  },

  updateNote: async (noteId, recruiterId, note) => {
    const updated = await applicationRepository.updateNoteForRecruiter(noteId, recruiterId, note);
    if (!updated) throw new Error("Note not found");
    return updated;
  },

  deleteNote: async (noteId, recruiterId) => {
    const deleted = await applicationRepository.deleteNoteForRecruiter(noteId, recruiterId);
    if (!deleted) throw new Error("Note not found");
    return true;
  },

  getAiScreening: async (id, recruiterId) => {
    const application = await applicationRepository.findByIdForRecruiter(id, recruiterId);
    if (!application) throw new Error("Application not found");
    return await applicationRepository.getAiScreening(id);
  },

  analyzeAiScreening: async (id, recruiterId) => {
    const application = await applicationRepository.findByIdForRecruiter(id, recruiterId);
    if (!application) throw new Error("Application not found");

    const key = String(id);
    const existingTask = inFlightAiScreenings.get(key);
    if (existingTask) {
      return existingTask;
    }

    const task = (async () => {
      const aiResult = await analyzeApplication(application);
      await applicationRepository.updateAiScreening(id, aiResult);
      return aiResult;
    })();

    inFlightAiScreenings.set(key, task);
    try {
      return await task;
    } finally {
      inFlightAiScreenings.delete(key);
    }
  },
};

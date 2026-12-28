import crypto from "crypto";
import { promises as fs } from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { app } from "../src/server.js";
import { pool } from "../src/config/db.js";
import { interviewService } from "../src/services/interviewService.js";
import { authService } from "../src/services/authService.js";
import { applicationRepository } from "../src/repositories/applicationRepository.js";
import { authRepository } from "../src/repositories/authRepository.js";

process.env.JWT_SECRET ||= "test_jwt_access_secret";
process.env.JWT_REFRESH_SECRET ||= "test_jwt_refresh_secret";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CV_UPLOAD_DIR = path.resolve(__dirname, "../uploads/cv");

const createToken = (user) =>
  jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );

describe("Transactions, CV Upload, Job Visibility, Analytics & SSE Ticket Tests", () => {
  const createdUserIds = [];
  const uploadedFiles = [];
  let recruiter, candidate;
  let activeJob, hiddenJob, deletedJob, applyJob;
  let appRow;
  let recruiterToken, candidateToken;

  beforeAll(async () => {
    const suffix = crypto.randomUUID().slice(0, 8);

    const recRes = await pool.query(
      `INSERT INTO users (login_name, password_hash, role) VALUES ($1, 'hash', 'recruiter') RETURNING id`,
      [`tx_rec_${suffix}@test.com`]
    );
    recruiter = { id: recRes.rows[0].id, email: `tx_rec_${suffix}@test.com`, name: "TX Recruiter", role: "recruiter" };
    createdUserIds.push(recruiter.id);
    await pool.query(`INSERT INTO recruiters (id, company_name, email) VALUES ($1, 'TX Corp', $2)`, [recruiter.id, recruiter.email]);
    recruiterToken = createToken(recruiter);

    const candRes = await pool.query(
      `INSERT INTO users (login_name, password_hash, role) VALUES ($1, 'orig_hash', 'candidate') RETURNING id`,
      [`tx_cand_${suffix}@test.com`]
    );
    candidate = { id: candRes.rows[0].id, email: `tx_cand_${suffix}@test.com`, name: "TX Candidate", role: "candidate" };
    createdUserIds.push(candidate.id);
    await pool.query(`INSERT INTO candidates (id, name, email) VALUES ($1, 'TX Candidate', $2)`, [candidate.id, candidate.email]);
    candidateToken = createToken(candidate);

    activeJob = (await pool.query(`INSERT INTO job_posts (recruiter_id, title, status) VALUES ($1, 'Active Role', 'active') RETURNING id`, [recruiter.id])).rows[0];
    hiddenJob = (await pool.query(`INSERT INTO job_posts (recruiter_id, title, status) VALUES ($1, 'Hidden Role', 'hidden') RETURNING id`, [recruiter.id])).rows[0];
    deletedJob = (await pool.query(`INSERT INTO job_posts (recruiter_id, title, status) VALUES ($1, 'Deleted Role', 'deleted') RETURNING id`, [recruiter.id])).rows[0];
    applyJob = (await pool.query(`INSERT INTO job_posts (recruiter_id, title, status) VALUES ($1, 'Apply Role', 'active') RETURNING id`, [recruiter.id])).rows[0];

    appRow = (
      await pool.query(
        `INSERT INTO applications (candidate_id, job_post_id, status) VALUES ($1, $2, 'reviewed') RETURNING id`,
        [candidate.id, activeJob.id]
      )
    ).rows[0];
  });

  afterAll(async () => {
    for (const f of uploadedFiles) {
      await fs.unlink(f).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::bigint[])", [createdUserIds]);
    }
    await pool.end();
  });

  it("1. interviewService.scheduleInterview rolls back interview, message, and status on failure", async () => {
    const spy = vi.spyOn(applicationRepository, "addEvent").mockRejectedValueOnce(new Error("forced failure"));

    await expect(
      interviewService.scheduleInterview(recruiter.id, {
        applicationId: appRow.id,
        interviewDateTime: new Date(Date.now() + 86400000).toISOString(),
        interviewerName: "Lead Dev",
        mode: "online",
        meetLink: "https://meet.example.com/room",
        location: "",
        notes: "Rollback test",
      })
    ).rejects.toThrow("forced failure");

    spy.mockRestore();

    const interviews = await pool.query("SELECT id FROM interviews WHERE application_id = $1", [appRow.id]);
    const messages = await pool.query("SELECT id FROM messages WHERE application_id = $1", [appRow.id]);
    const appCheck = await pool.query("SELECT status FROM applications WHERE id = $1", [appRow.id]);

    expect(interviews.rows.length).toBe(0);
    expect(messages.rows.length).toBe(0);
    expect(appCheck.rows[0].status).toBe("reviewed");
  });

  it("2. authService.resetPassword rolls back password update when markTokenAsUsed fails", async () => {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [candidate.id, tokenHash]
    );

    const spy = vi.spyOn(authRepository, "markTokenAsUsed").mockRejectedValueOnce(new Error("forced failure"));

    await expect(authService.resetPassword(rawToken, "NewPassword123!")).rejects.toThrow("forced failure");
    spy.mockRestore();

    const userRow = await pool.query("SELECT password_hash FROM users WHERE id = $1", [candidate.id]);
    const tokenRow = await pool.query("SELECT used FROM password_reset_tokens WHERE token = $1", [tokenHash]);
    expect(userRow.rows[0].password_hash).toBe("orig_hash");
    expect(tokenRow.rows[0].used).toBe(false);
  });

  it("3. CV upload rejects fake PDF magic bytes with 400 and leaves no orphan file on disk", async () => {
    await fs.mkdir(CV_UPLOAD_DIR, { recursive: true });
    const beforeFiles = new Set(await fs.readdir(CV_UPLOAD_DIR));

    const res = await request(app)
      .post("/api/applications/apply")
      .set("Authorization", `Bearer ${candidateToken}`)
      .field("jobId", String(applyJob.id))
      .attach("cvFile", Buffer.from("<html>not a pdf</html>"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      });

    expect(res.status).toBe(400);
    const afterFiles = await fs.readdir(CV_UPLOAD_DIR);
    const extraFiles = afterFiles.filter((f) => !beforeFiles.has(f));
    expect(extraFiles).toEqual([]);
  });

  it("4. CV upload accepts valid %PDF- file and returns 201", async () => {
    const res = await request(app)
      .post("/api/applications/apply")
      .set("Authorization", `Bearer ${candidateToken}`)
      .field("jobId", String(applyJob.id))
      .attach("cvFile", Buffer.from("%PDF-1.4\n%test\n"), {
        filename: "valid.pdf",
        contentType: "application/pdf",
      });

    expect(res.status).toBe(201);
    const filePath = res.body?.data?.cv_file_path;
    if (filePath) uploadedFiles.push(filePath);
  });

  it("5. GET /api/job-posts/:id exposes active jobs and hides hidden/deleted jobs", async () => {
    expect((await request(app).get(`/api/job-posts/${activeJob.id}`)).status).toBe(200);
    expect((await request(app).get(`/api/job-posts/${hiddenJob.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/job-posts/${deletedJob.id}`)).status).toBe(404);
  });

  it("6. GET /api/job-posts?salary_min=abc returns 400", async () => {
    const res = await request(app).get("/api/job-posts?salary_min=abc");
    expect(res.status).toBe(400);
  });

  it("7. GET /api/applications/recruiter/analytics returns complete dashboard schema and validates dates", async () => {
    const okRes = await request(app)
      .get("/api/applications/recruiter/analytics?startDate=2020-01-01&endDate=2030-12-31")
      .set("Authorization", `Bearer ${recruiterToken}`);

    expect(okRes.status).toBe(200);
    const data = okRes.body.data;
    expect(data).toHaveProperty("applicationsByStatus");
    expect(data.applicationsByStatus).toMatchObject({
      applied: expect.any(Number),
      reviewed: expect.any(Number),
      scheduled_interview: expect.any(Number),
      offer: expect.any(Number),
      accepted: expect.any(Number),
      declined: expect.any(Number),
      rejected: expect.any(Number),
    });
    expect(Array.isArray(data.applicationsByWeek)).toBe(true);
    expect(Array.isArray(data.applicationsByJob)).toBe(true);
    expect(typeof data.conversionRate).toBe("number");
    expect(typeof data.avgTimeToHire).toBe("number");
    expect(typeof data.interviewsThisWeek).toBe("number");

    const badDate = await request(app)
      .get("/api/applications/recruiter/analytics?startDate=not-a-date")
      .set("Authorization", `Bearer ${recruiterToken}`);
    expect(badDate.status).toBe(400);
  });

  it("8. One-time SSE ticket works once, rejects replay and missing ticket with 401", async () => {
    const ticketRes = await request(app)
      .post("/api/notifications/ticket")
      .set("Authorization", `Bearer ${candidateToken}`);

    expect(ticketRes.status).toBe(201);
    expect(ticketRes.body.expiresInSeconds).toBe(30);
    const ticket = ticketRes.body.ticket;
    expect(typeof ticket).toBe("string");

    const server = app.listen(0);
    try {
      const { port } = server.address();

      const first = await new Promise((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${port}/api/notifications/stream?ticket=${encodeURIComponent(ticket)}`,
          (res) => {
            const info = { statusCode: res.statusCode, contentType: res.headers["content-type"] };
            res.destroy();
            resolve(info);
          }
        );
        req.on("error", reject);
      });

      expect(first.statusCode).toBe(200);
      expect(first.contentType).toContain("text/event-stream");

      const replay = await request(app).get(`/api/notifications/stream?ticket=${encodeURIComponent(ticket)}`);
      expect(replay.status).toBe(401);

      const missing = await request(app).get("/api/notifications/stream");
      expect(missing.status).toBe(401);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("9. Duplicate apply returns 409, hidden/expired jobs are blocked, and GET /applications returns camelCase fields", async () => {
    const pdfBuf = Buffer.from("%PDF-1.4\n%test\n");

    // Duplicate apply to applyJob (already applied in test #4)
    const dupRes = await request(app)
      .post("/api/applications/apply")
      .set("Authorization", `Bearer ${candidateToken}`)
      .field("jobId", String(applyJob.id))
      .attach("cvFile", pdfBuf, { filename: "dup.pdf", contentType: "application/pdf" });
    expect(dupRes.status).toBe(409);

    // Hidden job returns 404
    const hiddenRes = await request(app)
      .post("/api/applications/apply")
      .set("Authorization", `Bearer ${candidateToken}`)
      .field("jobId", String(hiddenJob.id))
      .attach("cvFile", pdfBuf, { filename: "hidden.pdf", contentType: "application/pdf" });
    expect(hiddenRes.status).toBe(404);

    // Expired job returns 409
    const expiredJob = (
      await pool.query(
        `INSERT INTO job_posts (recruiter_id, title, status, deadline) VALUES ($1, 'Expired Role', 'active', CURRENT_DATE - INTERVAL '2 days') RETURNING id`,
        [recruiter.id]
      )
    ).rows[0];
    const expiredRes = await request(app)
      .post("/api/applications/apply")
      .set("Authorization", `Bearer ${candidateToken}`)
      .field("jobId", String(expiredJob.id))
      .attach("cvFile", pdfBuf, { filename: "expired.pdf", contentType: "application/pdf" });
    expect(expiredRes.status).toBe(409);

    // GET /api/applications returns camelCase contract fields
    const listRes = await request(app)
      .get("/api/applications")
      .set("Authorization", `Bearer ${candidateToken}`);
    expect(listRes.status).toBe(200);
    const list = Array.isArray(listRes.body) ? listRes.body : listRes.body.data;
    const firstApp = list[0];
    expect(firstApp).toHaveProperty("jobPostId");
    expect(firstApp).toHaveProperty("jobTitle");
    expect(firstApp).toHaveProperty("companyName");
    expect(firstApp).toHaveProperty("location");
    expect(firstApp).toHaveProperty("applicationDate");
  });

  it("10. Partial PUT /api/job-posts/:id preserves omitted fields and PATCH status toggles active/hidden", async () => {
    const jobRes = await pool.query(
      `INSERT INTO job_posts (recruiter_id, title, description, location, status)
       VALUES ($1, 'Original Title', 'Keep this description', 'Hanoi', 'active')
       RETURNING id`,
      [recruiter.id]
    );
    const jobId = jobRes.rows[0].id;

    const putRes = await request(app)
      .put(`/api/job-posts/${jobId}`)
      .set("Authorization", `Bearer ${recruiterToken}`)
      .send({ title: "Updated Title" });
    expect(putRes.status).toBe(200);
    expect(putRes.body.title).toBe("Updated Title");
    expect(putRes.body.description).toBe("Keep this description");
    expect(putRes.body.location).toBe("Hanoi");

    const hideRes = await request(app)
      .patch(`/api/job-posts/${jobId}/status`)
      .set("Authorization", `Bearer ${recruiterToken}`)
      .send({ status: "hidden" });
    expect(hideRes.status).toBe(200);
    expect(hideRes.body.status).toBe("hidden");

    const deletedToggle = await request(app)
      .patch(`/api/job-posts/${deletedJob.id}/status`)
      .set("Authorization", `Bearer ${recruiterToken}`)
      .send({ status: "active" });
    expect(deletedToggle.status).toBe(404);
  });

  it("11. POST /api/interviews succeeds without notes, blocks overlapping slot (409), and PUT rejects past date (400)", async () => {
    const slot = new Date(Date.now() + 2 * 86400000).toISOString();
    const createRes = await request(app)
      .post("/api/interviews")
      .set("Authorization", `Bearer ${recruiterToken}`)
      .send({
        applicationId: appRow.id,
        interviewDateTime: slot,
        interviewerName: "No Notes Interviewer",
        mode: "online",
        meetLink: "https://meet.example.com/nonotes",
      });
    expect(createRes.status).toBe(201);
    const interviewId = createRes.body.interview?.id ?? createRes.body.id;
    expect(interviewId).toBeTruthy();

    // Overlapping slot for same candidate/interviewer (+10 min) -> 409
    const overlapSlot = new Date(new Date(slot).getTime() + 10 * 60000).toISOString();
    const overlapRes = await request(app)
      .post("/api/interviews")
      .set("Authorization", `Bearer ${recruiterToken}`)
      .send({
        applicationId: appRow.id,
        interviewDateTime: overlapSlot,
        interviewerName: "No Notes Interviewer",
        mode: "online",
      });
    expect(overlapRes.status).toBe(409);

    // PUT with past date -> 400
    const pastRes = await request(app)
      .put(`/api/interviews/${interviewId}`)
      .set("Authorization", `Bearer ${recruiterToken}`)
      .send({
        interviewDateTime: new Date(Date.now() - 86400000).toISOString(),
      });
    expect(pastRes.status).toBe(400);
  });
});

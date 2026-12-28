import crypto from "crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { app } from "../src/server.js";
import { pool } from "../src/config/db.js";

process.env.JWT_SECRET ||= "test_jwt_access_secret";
process.env.JWT_REFRESH_SECRET ||= "test_jwt_refresh_secret";

const createToken = (user) =>
  jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );

describe("Phase 1 Security & State Machine Tests", () => {
  const createdUserIds = [];
  let recruiterA, recruiterB, candidateA, candidateB;
  let jobA, jobB;
  let appA, appB;
  let tokenRecruiterA, tokenRecruiterB, tokenCandidateA, tokenCandidateB;

  beforeAll(async () => {
    const suffix = crypto.randomUUID().slice(0, 8);

    const resRecA = await pool.query(
      `INSERT INTO users (login_name, password_hash, role) VALUES ($1, 'hash', 'recruiter') RETURNING id`,
      [`rec_a_${suffix}@test.com`]
    );
    recruiterA = { id: resRecA.rows[0].id, email: `rec_a_${suffix}@test.com`, name: "Recruiter A", role: "recruiter" };
    createdUserIds.push(recruiterA.id);
    await pool.query(`INSERT INTO recruiters (id, company_name, email) VALUES ($1, 'Company A', $2)`, [recruiterA.id, recruiterA.email]);
    tokenRecruiterA = createToken(recruiterA);

    const resRecB = await pool.query(
      `INSERT INTO users (login_name, password_hash, role) VALUES ($1, 'hash', 'recruiter') RETURNING id`,
      [`rec_b_${suffix}@test.com`]
    );
    recruiterB = { id: resRecB.rows[0].id, email: `rec_b_${suffix}@test.com`, name: "Recruiter B", role: "recruiter" };
    createdUserIds.push(recruiterB.id);
    await pool.query(`INSERT INTO recruiters (id, company_name, email) VALUES ($1, 'Company B', $2)`, [recruiterB.id, recruiterB.email]);
    tokenRecruiterB = createToken(recruiterB);

    const resCandA = await pool.query(
      `INSERT INTO users (login_name, password_hash, role) VALUES ($1, 'hash', 'candidate') RETURNING id`,
      [`cand_a_${suffix}@test.com`]
    );
    candidateA = { id: resCandA.rows[0].id, email: `cand_a_${suffix}@test.com`, name: "Candidate A", role: "candidate" };
    createdUserIds.push(candidateA.id);
    await pool.query(`INSERT INTO candidates (id, name, email) VALUES ($1, 'Candidate A', $2)`, [candidateA.id, candidateA.email]);
    tokenCandidateA = createToken(candidateA);

    const resCandB = await pool.query(
      `INSERT INTO users (login_name, password_hash, role) VALUES ($1, 'hash', 'candidate') RETURNING id`,
      [`cand_b_${suffix}@test.com`]
    );
    candidateB = { id: resCandB.rows[0].id, email: `cand_b_${suffix}@test.com`, name: "Candidate B", role: "candidate" };
    createdUserIds.push(candidateB.id);
    await pool.query(`INSERT INTO candidates (id, name, email) VALUES ($1, 'Candidate B', $2)`, [candidateB.id, candidateB.email]);
    tokenCandidateB = createToken(candidateB);

    const resJobA = await pool.query(
      `INSERT INTO job_posts (recruiter_id, title, status) VALUES ($1, 'Job A', 'active') RETURNING id`,
      [recruiterA.id]
    );
    jobA = resJobA.rows[0];

    const resJobB = await pool.query(
      `INSERT INTO job_posts (recruiter_id, title, status) VALUES ($1, 'Job B', 'active') RETURNING id`,
      [recruiterB.id]
    );
    jobB = resJobB.rows[0];

    const resAppA = await pool.query(
      `INSERT INTO applications (candidate_id, job_post_id, status) VALUES ($1, $2, 'applied') RETURNING id, status`,
      [candidateA.id, jobA.id]
    );
    appA = resAppA.rows[0];

    const resAppB = await pool.query(
      `INSERT INTO applications (candidate_id, job_post_id, status) VALUES ($1, $2, 'applied') RETURNING id, status`,
      [candidateB.id, jobB.id]
    );
    appB = resAppB.rows[0];
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::bigint[])", [createdUserIds]);
    }
    await pool.end();
  });

  it("1. Recruiter A can update status of application under own job", async () => {
    const res = await request(app)
      .patch(`/api/applications/${appA.id}/status`)
      .set("Authorization", `Bearer ${tokenRecruiterA}`)
      .send({ status: "reviewed" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const check = await pool.query("SELECT status FROM applications WHERE id = $1", [appA.id]);
    expect(check.rows[0].status).toBe("reviewed");
  });

  it("2. Recruiter A is FORBIDDEN from updating status of application under Recruiter B job (BOLA/IDOR)", async () => {
    const res = await request(app)
      .patch(`/api/applications/${appB.id}/status`)
      .set("Authorization", `Bearer ${tokenRecruiterA}`)
      .send({ status: "reviewed" });

    expect(res.status).toBe(404);

    const check = await pool.query("SELECT status FROM applications WHERE id = $1", [appB.id]);
    expect(check.rows[0].status).toBe("applied");
  });

  it("3. Recruiter A is FORBIDDEN from updating rating of Recruiter B application", async () => {
    const res = await request(app)
      .patch(`/api/applications/${appB.id}/rating`)
      .set("Authorization", `Bearer ${tokenRecruiterA}`)
      .send({ rating: 5 });

    expect(res.status).toBe(404);

    const check = await pool.query("SELECT rating FROM applications WHERE id = $1", [appB.id]);
    expect(check.rows[0].rating).toBeNull();
  });

  it("4. Recruiter A is FORBIDDEN from scheduling interview for Recruiter B application", async () => {
    const res = await request(app)
      .post(`/api/interviews`)
      .set("Authorization", `Bearer ${tokenRecruiterA}`)
      .send({
        applicationId: appB.id,
        interviewDateTime: new Date(Date.now() + 86400000).toISOString(),
        interviewerName: "Interviewer Test",
        mode: "online",
      });

    expect(res.status).toBe(404);

    const check = await pool.query("SELECT id FROM interviews WHERE application_id = $1", [appB.id]);
    expect(check.rows.length).toBe(0);
  });

  it("5. Candidate A is FORBIDDEN from accepting Candidate B offer (IDOR)", async () => {
    const res = await request(app)
      .post(`/api/applications/${appB.id}/accept`)
      .set("Authorization", `Bearer ${tokenCandidateA}`);

    expect(res.status).toBe(404);

    const check = await pool.query("SELECT status FROM applications WHERE id = $1", [appB.id]);
    expect(check.rows[0].status).toBe("applied");
  });

  it("6. Candidate A cannot accept 'reviewed' application; succeeds only after Recruiter sends 'offer'", async () => {
    // appA is currently 'reviewed' from Test #1
    const premature = await request(app)
      .post(`/api/applications/${appA.id}/accept`)
      .set("Authorization", `Bearer ${tokenCandidateA}`);

    expect(premature.status).toBe(409);
    const checkPremature = await pool.query("SELECT status FROM applications WHERE id = $1", [appA.id]);
    expect(checkPremature.rows[0].status).toBe("reviewed");

    const offerRes = await request(app)
      .post(`/api/applications/${appA.id}/offer`)
      .set("Authorization", `Bearer ${tokenRecruiterA}`);

    expect(offerRes.status).toBe(200);
    const checkOffered = await pool.query("SELECT status FROM applications WHERE id = $1", [appA.id]);
    expect(checkOffered.rows[0].status).toBe("offer");

    const acceptRes = await request(app)
      .post(`/api/applications/${appA.id}/accept`)
      .set("Authorization", `Bearer ${tokenCandidateA}`);

    expect(acceptRes.status).toBe(200);
    const checkAccepted = await pool.query("SELECT status FROM applications WHERE id = $1", [appA.id]);
    expect(checkAccepted.rows[0].status).toBe("accepted");
  });

  it("7. State machine blocks reverting accepted app and blocks accepting rejected app", async () => {
    const revertRes = await request(app)
      .patch(`/api/applications/${appA.id}/status`)
      .set("Authorization", `Bearer ${tokenRecruiterA}`)
      .send({ status: "reviewed" });

    expect(revertRes.status).toBe(409);

    const rejectRes = await request(app)
      .post(`/api/applications/${appB.id}/reject`)
      .set("Authorization", `Bearer ${tokenRecruiterB}`)
      .send({
        reason: "Candidate skills did not match requirements",
        emailBody: "Thank you for applying. We will not be moving forward at this time.",
      });

    expect(rejectRes.status).toBe(200);

    const acceptRejected = await request(app)
      .post(`/api/applications/${appB.id}/accept`)
      .set("Authorization", `Bearer ${tokenCandidateB}`);

    expect(acceptRejected.status).toBe(409);
    const checkRejected = await pool.query("SELECT status FROM applications WHERE id = $1", [appB.id]);
    expect(checkRejected.rows[0].status).toBe("rejected");
  });

  it("8. Public signup with role 'hr_manager' is REJECTED", async () => {
    const res = await request(app)
      .post(`/api/auth/signup`)
      .send({
        name: "Malicious HR",
        email: `malicious_hr_${crypto.randomUUID().slice(0, 8)}@test.com`,
        password: "Password123!",
        role: "hr_manager",
      });

    expect(res.status).toBe(400);
  });

  it("9. Public signup with role 'interviewer' is REJECTED", async () => {
    const res = await request(app)
      .post(`/api/auth/signup`)
      .send({
        name: "Malicious Interviewer",
        email: `malicious_iv_${crypto.randomUUID().slice(0, 8)}@test.com`,
        password: "Password123!",
        role: "interviewer",
      });

    expect(res.status).toBe(400);
  });

  it("10. Public signup with role 'candidate' is ALLOWED and cleaned up", async () => {
    const res = await request(app)
      .post(`/api/auth/signup`)
      .send({
        name: "Legit Candidate",
        email: `legit_${crypto.randomUUID().slice(0, 8)}@test.com`,
        password: "Password123!",
        role: "candidate",
      });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe("candidate");
    createdUserIds.push(res.body.user.id);
  });

  it("11. Unauthenticated request without token is REJECTED with 401", async () => {
    const res = await request(app)
      .patch(`/api/applications/${appA.id}/status`)
      .send({ status: "accepted" });

    expect(res.status).toBe(401);
  });

  it("12. State machine blocks reject and scheduleInterview on accepted/rejected applications with 409", async () => {
    // appA is 'accepted' from Test #6, appB is 'rejected' from Test #7
    const rejectAccepted = await request(app)
      .post(`/api/applications/${appA.id}/reject`)
      .set("Authorization", `Bearer ${tokenRecruiterA}`)
      .send({
        reason: "Late rejection attempt",
        emailBody: "This rejection attempt should be blocked by the state machine.",
      });
    expect(rejectAccepted.status).toBe(409);

    const scheduleAccepted = await request(app)
      .post("/api/interviews")
      .set("Authorization", `Bearer ${tokenRecruiterA}`)
      .send({
        applicationId: appA.id,
        interviewDateTime: new Date(Date.now() + 86400000).toISOString(),
        interviewerName: "Lead Dev",
        mode: "online",
      });
    expect(scheduleAccepted.status).toBe(409);

    const scheduleRejected = await request(app)
      .post("/api/interviews")
      .set("Authorization", `Bearer ${tokenRecruiterB}`)
      .send({
        applicationId: appB.id,
        interviewDateTime: new Date(Date.now() + 86400000).toISOString(),
        interviewerName: "Lead Dev",
        mode: "online",
      });
    expect(scheduleRejected.status).toBe(409);
  });

  it("13. Recruiter A cannot message Candidate B using own jobPostId without matching application (IDOR)", async () => {
    const res = await request(app)
      .post("/api/messages")
      .set("Authorization", `Bearer ${tokenRecruiterA}`)
      .send({
        receiverCandidateId: candidateB.id,
        jobPostId: jobA.id,
        subject: "Unsolicited",
        content: "Should be blocked by IDOR check",
      });

    expect(res.status).toBe(403);
  });
});

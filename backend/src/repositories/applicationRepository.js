import { pool } from "../config/db.js";

export const applicationRepository = {
  findAll: async () => {
    const result = await pool.query(
      `SELECT a.*, j.title as job_title, r.company_name
       FROM applications a
       JOIN job_posts j ON a.job_post_id = j.id
       JOIN recruiters r ON j.recruiter_id = r.id
       ORDER BY a.applied_at DESC`
    );
    return result.rows;
  },

  findByCandidateId: async (candidateId) => {
    const result = await pool.query(
      `SELECT a.*, j.title as job_title, j.location, r.company_name
       FROM applications a
       JOIN job_posts j ON a.job_post_id = j.id
       JOIN recruiters r ON j.recruiter_id = r.id
       WHERE a.candidate_id = $1
       ORDER BY a.applied_at DESC`,
      [candidateId]
    );
    return result.rows;
  },

  findForRecruiter: async (recruiterId, { page = 1, limit = 10, jobPostId, sortBy = "applied_at", sortOrder = "desc" } = {}) => {
    const offset = (page - 1) * limit;
    let query = `
      SELECT a.*, c.name as candidate_name, c.email as candidate_email, c.phone as candidate_phone, j.title as job_title, r.company_name
      FROM applications a
      JOIN candidates c ON a.candidate_id = c.id
      JOIN job_posts j ON a.job_post_id = j.id
      JOIN recruiters r ON j.recruiter_id = r.id
      WHERE j.recruiter_id = $1
    `;
    const params = [recruiterId];

    if (jobPostId) {
      query += ` AND a.job_post_id = $${params.length + 1}`;
      params.push(jobPostId);
    }

    const orderDirection = String(sortOrder).toLowerCase() === "asc" ? "ASC" : "DESC";
    let orderByClause = "ORDER BY a.applied_at DESC";

    if (sortBy === "ai_score") {
      orderByClause = `ORDER BY a.ai_score ${orderDirection} NULLS LAST, a.applied_at DESC`;
    } else {
      orderByClause = `ORDER BY a.applied_at ${orderDirection}`;
    }

    query += ` ${orderByClause} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);
    return result.rows;
  },

  updateAiScreening: async (id, { score, recommendation, summary, strengths, weaknesses }) => {
    const result = await pool.query(
      `UPDATE applications
       SET ai_score = $1,
           ai_recommendation = $2,
           ai_summary = $3,
           ai_strengths = $4,
           ai_weaknesses = $5,
           ai_screened_at = now()
       WHERE id = $6
       RETURNING *`,
      [
        score,
        recommendation,
        summary,
        JSON.stringify(strengths || []),
        JSON.stringify(weaknesses || []),
        id,
      ]
    );
    return result.rows[0] || null;
  },

  getAiScreening: async (id) => {
    const result = await pool.query(
      `SELECT
          ai_score AS score,
          ai_recommendation AS recommendation,
          ai_summary AS summary,
          ai_strengths AS strengths,
          ai_weaknesses AS weaknesses,
          ai_screened_at AS screened_at
       FROM applications
       WHERE id = $1`,
      [id]
    );
    return result.rows[0] || null;
  },

  getRecruiterActivity: async (recruiterId, limit = 20) => {
    const result = await pool.query(
      `SELECT ae.*, a.id AS application_id, c.name AS candidate_name, j.title AS job_title
       FROM application_events ae
       JOIN applications a ON ae.application_id = a.id
       JOIN candidates c ON a.candidate_id = c.id
       JOIN job_posts j ON a.job_post_id = j.id
       WHERE j.recruiter_id = $1
       ORDER BY ae.created_at DESC
       LIMIT $2`,
      [recruiterId, limit]
    );
    return result.rows;
  },

  getRecruiterAnalytics: async (recruiterId, { startDate, endDate } = {}) => {
    const clauses = ["j.recruiter_id = $1"];
    const params = [recruiterId];

    if (startDate) {
      params.push(startDate);
      clauses.push(`a.applied_at >= $${params.length}::date`);
    }

    if (endDate) {
      params.push(endDate);
      clauses.push(`a.applied_at < ($${params.length}::date + INTERVAL '1 day')`);
    }

    const whereSql = clauses.join(" AND ");

    const [statusResult, weeklyResult, topJobsResult, avgTimeResult, interviewsWeekResult] = await Promise.all([
      pool.query(
        `SELECT a.status, COUNT(*)::int AS count
         FROM applications a
         JOIN job_posts j ON a.job_post_id = j.id
         WHERE ${whereSql}
         GROUP BY a.status`,
        params
      ),
      pool.query(
        `SELECT TO_CHAR(date_trunc('week', a.applied_at), 'YYYY-MM-DD') AS week,
                COUNT(*)::int AS count
         FROM applications a
         JOIN job_posts j ON a.job_post_id = j.id
         WHERE ${whereSql}
         GROUP BY date_trunc('week', a.applied_at)
         ORDER BY date_trunc('week', a.applied_at) ASC`,
        params
      ),
      pool.query(
        `SELECT j.id, j.title, COUNT(a.id)::int AS count
         FROM applications a
         JOIN job_posts j ON a.job_post_id = j.id
         WHERE ${whereSql}
         GROUP BY j.id, j.title
         ORDER BY count DESC, j.id DESC
         LIMIT 8`,
        params
      ),
      pool.query(
        `SELECT COALESCE(
                  ROUND(AVG(EXTRACT(EPOCH FROM (accepted_evt.accepted_at - a.applied_at)) / 86400.0)::numeric, 1),
                  0
                )::float AS avg_days
         FROM applications a
         JOIN job_posts j ON a.job_post_id = j.id
         JOIN LATERAL (
           SELECT MIN(ae.created_at) AS accepted_at
           FROM application_events ae
           WHERE ae.application_id = a.id AND ae.event_type = 'offer_accepted'
         ) accepted_evt ON accepted_evt.accepted_at IS NOT NULL
         WHERE ${whereSql} AND a.status = 'accepted'`,
        params
      ),
      pool.query(
        `SELECT COUNT(*)::int AS count
         FROM interviews i
         JOIN applications a ON i.application_id = a.id
         JOIN job_posts j ON a.job_post_id = j.id
         WHERE j.recruiter_id = $1
           AND i.interview_datetime >= date_trunc('week', now())
           AND i.interview_datetime < date_trunc('week', now()) + INTERVAL '7 days'`,
        [recruiterId]
      ),
    ]);

    return {
      statusRows: statusResult.rows,
      weeklyRows: weeklyResult.rows,
      topJobsRows: topJobsResult.rows,
      avgTimeToHire: Number(avgTimeResult.rows[0]?.avg_days || 0),
      interviewsThisWeek: Number(interviewsWeekResult.rows[0]?.count || 0),
    };
  },

  countForRecruiter: async (recruiterId, jobPostId) => {
    let query = `
      SELECT COUNT(*) 
      FROM applications a
      JOIN job_posts j ON a.job_post_id = j.id
      WHERE j.recruiter_id = $1
    `;
    const params = [recruiterId];

    if (jobPostId) {
      query += ` AND a.job_post_id = $2`;
      params.push(jobPostId);
    }

    const result = await pool.query(query, params);
    return parseInt(result.rows[0].count);
  },

  findById: async (id) => {
    const result = await pool.query(
      `SELECT
          a.*,
          c.name AS candidate_name,
          c.email AS candidate_email,
          c.phone AS candidate_phone,
          c.skills AS candidate_skills,
          c.experience AS candidate_experience,
          j.title AS job_title,
          j.description AS job_description,
          j.responsibilities AS job_responsibilities,
          j.requirements AS job_requirements,
          j.experience AS job_experience,
          j.employment_type,
          r.company_name
       FROM applications a
       JOIN candidates c ON a.candidate_id = c.id
       JOIN job_posts j ON a.job_post_id = j.id
       JOIN recruiters r ON j.recruiter_id = r.id
       WHERE a.id = $1`,
      [id]
    );
    return result.rows[0] || null;
  },

  findByIdForRecruiter: async (id, recruiterId, client = pool, forUpdate = false) => {
    const result = await client.query(
      `SELECT
          a.*,
          c.name AS candidate_name,
          c.email AS candidate_email,
          c.phone AS candidate_phone,
          c.skills AS candidate_skills,
          c.experience AS candidate_experience,
          j.title AS job_title,
          j.description AS job_description,
          j.responsibilities AS job_responsibilities,
          j.requirements AS job_requirements,
          j.experience AS job_experience,
          j.employment_type,
          r.company_name
       FROM applications a
       JOIN candidates c ON a.candidate_id = c.id
       JOIN job_posts j ON a.job_post_id = j.id
       JOIN recruiters r ON j.recruiter_id = r.id
       WHERE a.id = $1 AND j.recruiter_id = $2${forUpdate ? " FOR UPDATE OF a" : ""}`,
      [id, recruiterId]
    );
    return result.rows[0] || null;
  },

  findByIdForCandidate: async (id, candidateId, client = pool) => {
    const result = await client.query(
      `SELECT id, status
       FROM applications
       WHERE id = $1 AND candidate_id = $2
       LIMIT 1`,
      [id, candidateId]
    );
    return result.rows[0] || null;
  },

  create: async (candidateId, jobPostId, cvData, coverLetter, client = pool) => {
    const result = await client.query(
      `INSERT INTO applications (
        candidate_id, job_post_id, cover_letter,
        cv_file_path, cv_file_name, cv_mime_type, cv_file_size_bytes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        candidateId, jobPostId, coverLetter,
        cvData.path, cvData.name, cvData.mimetype, cvData.size
      ]
    );
    return result.rows[0];
  },

  update: async (id, candidateId, data, isAdmin = false) => {
    const result = await pool.query(
      `UPDATE applications
       SET cover_letter = COALESCE($1, cover_letter)
       WHERE id = $2${isAdmin ? "" : " AND candidate_id = $3"}
       RETURNING *`,
      isAdmin
        ? [data.coverLetter ?? data.cover_letter ?? null, id]
        : [data.coverLetter ?? data.cover_letter ?? null, id, candidateId]
    );
    return result.rows[0] || null;
  },

  delete: async (id, candidateId, isAdmin = false) => {
    const result = await pool.query(
      `DELETE FROM applications WHERE id = $1${isAdmin ? "" : " AND candidate_id = $2"} RETURNING id, cv_file_path`,
      isAdmin ? [id] : [id, candidateId]
    );
    return result.rows[0] || null;
  },

  updateStatusForRecruiter: async (id, recruiterId, status, client = pool) => {
    const result = await client.query(
      `UPDATE applications a
       SET status = $1
       FROM job_posts jp
       WHERE a.job_post_id = jp.id
         AND a.id = $2
         AND jp.recruiter_id = $3
       RETURNING a.*`,
      [status, id, recruiterId]
    );
    return result.rows[0] || null;
  },

  rejectForRecruiter: async (id, recruiterId, reason, emailBody, client = pool) => {
    const result = await client.query(
      `UPDATE applications a
       SET status = 'rejected',
           rejection_reason = $1,
           rejection_email_body = $2
       FROM job_posts jp
       WHERE a.job_post_id = jp.id
         AND a.id = $3
         AND jp.recruiter_id = $4
       RETURNING a.*`,
      [reason, emailBody, id, recruiterId]
    );
    return result.rows[0] || null;
  },

  updateRatingForRecruiter: async (id, recruiterId, rating, client = pool) => {
    const result = await client.query(
      `UPDATE applications a
       SET rating = $1
       FROM job_posts jp
       WHERE a.job_post_id = jp.id
         AND a.id = $2
         AND jp.recruiter_id = $3
       RETURNING a.*`,
      [rating, id, recruiterId]
    );
    return result.rows[0] || null;
  },

  acceptOfferForCandidate: async (id, candidateId, client = pool) => {
    const result = await client.query(
      `UPDATE applications
       SET status = 'accepted'
       WHERE id = $1 AND candidate_id = $2 AND status = 'offer'
       RETURNING *`,
      [id, candidateId]
    );
    return result.rows[0] || null;
  },

  declineOfferForCandidate: async (id, candidateId, reason, client = pool) => {
    const result = await client.query(
      `UPDATE applications
       SET status = 'declined',
           rejection_reason = $1
       WHERE id = $2 AND candidate_id = $3 AND status = 'offer'
       RETURNING *`,
      [reason || "Candidate declined the offer", id, candidateId]
    );
    return result.rows[0] || null;
  },

  addEvent: async (applicationId, actorId, type, title, description, metadata = {}, client = pool) => {
    await client.query(
      `INSERT INTO application_events (application_id, actor_user_id, event_type, title, description, metadata)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [applicationId, actorId, type, title, description, metadata]
    );
  },

  getNotes: async (applicationId) => {
    const result = await pool.query(
      "SELECT * FROM application_notes WHERE application_id = $1 ORDER BY created_at DESC",
      [applicationId]
    );
    return result.rows;
  },

  getNotesForRecruiter: async (applicationId, recruiterId) => {
    const result = await pool.query(
      `SELECT an.*
       FROM application_notes an
       INNER JOIN applications a ON a.id = an.application_id
       INNER JOIN job_posts jp ON jp.id = a.job_post_id
       WHERE an.application_id = $1 AND jp.recruiter_id = $2
       ORDER BY an.created_at DESC`,
      [applicationId, recruiterId]
    );
    return result.rows;
  },

  addNoteForRecruiter: async (applicationId, recruiterId, note) => {
    const result = await pool.query(
      `INSERT INTO application_notes (application_id, recruiter_id, note)
       SELECT $1, $2, $3
       WHERE EXISTS (
         SELECT 1 FROM applications a
         INNER JOIN job_posts jp ON jp.id = a.job_post_id
         WHERE a.id = $1 AND jp.recruiter_id = $2
       )
       RETURNING *`,
      [applicationId, recruiterId, note]
    );
    return result.rows[0] || null;
  },

  updateNoteForRecruiter: async (noteId, recruiterId, note) => {
    const result = await pool.query(
      `UPDATE application_notes an
       SET note = $1, updated_at = now()
       FROM applications a
       INNER JOIN job_posts jp ON jp.id = a.job_post_id
       WHERE an.id = $2
         AND an.application_id = a.id
         AND jp.recruiter_id = $3
       RETURNING an.*`,
      [note, noteId, recruiterId]
    );
    return result.rows[0] || null;
  },

  deleteNoteForRecruiter: async (noteId, recruiterId) => {
    const result = await pool.query(
      `DELETE FROM application_notes an
       USING applications a, job_posts jp
       WHERE an.id = $1
         AND an.application_id = a.id
         AND a.job_post_id = jp.id
         AND jp.recruiter_id = $2
       RETURNING an.id`,
      [noteId, recruiterId]
    );
    return result.rowCount > 0;
  },

  getEvents: async (applicationId) => {
    const result = await pool.query(
      "SELECT * FROM application_events WHERE application_id = $1 ORDER BY created_at ASC",
      [applicationId]
    );
    return result.rows;
  },
};

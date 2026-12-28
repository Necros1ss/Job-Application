import { pool } from "../config/db.js";

const SORT_SQL = {
  newest: "jp.created_at DESC, jp.id DESC",
  oldest: "jp.created_at ASC, jp.id ASC",
  deadline: "jp.deadline ASC NULLS LAST, jp.created_at DESC, jp.id DESC",
};

export const jobPostRepository = {
  findAll: async ({ whereSql, params, limit, offset, sort }) => {
    const query = `
      SELECT
          jp.*,
          r.company_name, r.phone, r.website, r.address, r.industry, r.email
       FROM job_posts jp
       LEFT JOIN recruiters r ON r.id = jp.recruiter_id
       ${whereSql}
       ORDER BY ${SORT_SQL[sort] || SORT_SQL.newest}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;
    const result = await pool.query(query, [...params, limit, offset]);
    return result.rows;
  },

  countAll: async ({ whereSql, params }) => {
    const query = `
      SELECT COUNT(*)::int AS total
      FROM job_posts jp
      LEFT JOIN recruiters r ON r.id = jp.recruiter_id
      ${whereSql}
    `;
    const result = await pool.query(query, params);
    return result.rows[0]?.total || 0;
  },

  findMine: async (recruiterId) => {
    const result = await pool.query(
      `SELECT
          jp.*,
          r.company_name, r.phone, r.website, r.address, r.industry, r.email,
          COALESCE(COUNT(a.id), 0) AS applicant_count
       FROM job_posts jp
       LEFT JOIN recruiters r ON r.id = jp.recruiter_id
       LEFT JOIN applications a ON a.job_post_id = jp.id
       WHERE jp.recruiter_id = $1
       GROUP BY
          jp.id, r.id
       ORDER BY jp.created_at DESC, jp.id DESC`,
      [recruiterId]
    );
    return result.rows;
  },

  findById: async (id) => {
    const result = await pool.query(
      `SELECT
          jp.*,
          r.company_name, r.phone, r.website, r.address, r.industry, r.email
       FROM job_posts jp
       LEFT JOIN recruiters r ON r.id = jp.recruiter_id
       WHERE jp.id = $1 AND jp.status = 'active'`,
       [id]
    );
    return result.rows[0] || null;
  },

  create: async (data) => {
    const { 
      recruiter_id, title, description, location, salary, 
      experience, employment_type, deadline, responsibilities, requirements 
    } = data;
    
    const result = await pool.query(
      `INSERT INTO job_posts (
        recruiter_id, title, description, location, salary,
        experience, employment_type, deadline, responsibilities, requirements
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING id`,
      [
        recruiter_id, title, description, location, salary,
        experience, employment_type, deadline, responsibilities, requirements
      ]
    );
    return result.rows[0];
  },

  update: async (id, recruiterId, data) => {
    const {
      title, description, location, salary,
      experience, employment_type, deadline, responsibilities, requirements, status
    } = data;
    const clearDeadline = deadline === null;

    const result = await pool.query(
      `UPDATE job_posts
       SET title = COALESCE($1, title),
           description = COALESCE($2, description),
           location = COALESCE($3, location),
           salary = COALESCE($4, salary),
           experience = COALESCE($5, experience),
           employment_type = COALESCE($6, employment_type),
           deadline = CASE WHEN $13::boolean THEN NULL ELSE COALESCE($7, deadline) END,
           responsibilities = COALESCE($8, responsibilities),
           requirements = COALESCE($9, requirements),
           status = COALESCE($10::job_post_status, status)
       WHERE id = $11 AND recruiter_id = $12 AND status <> 'deleted'
       RETURNING *`,
      [
        title ?? null, description ?? null, location ?? null, salary ?? null,
        experience ?? null, employment_type ?? null, clearDeadline ? null : (deadline ?? null),
        responsibilities ?? null, requirements ?? null, status ?? null,
        id, recruiterId, clearDeadline
      ]
    );
    return result.rows[0] || null;
  },

  updateStatus: async (id, recruiterId, status) => {
    const result = await pool.query(
      `UPDATE job_posts
       SET status = $1::job_post_status
       WHERE id = $2 AND recruiter_id = $3 AND status <> 'deleted'
       RETURNING id, status`,
      [status, id, recruiterId]
    );
    return result.rows[0] || null;
  },

  delete: async (id, recruiterId) => {
    const result = await pool.query(
      `DELETE FROM job_posts WHERE id = $1 AND recruiter_id = $2 RETURNING id`,
      [id, recruiterId]
    );
    return result.rowCount > 0;
  },
};

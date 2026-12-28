import { z } from "zod";

const emptyToUndefined = (value) => (value === "" ? undefined : value);

const futureDateTime = z
  .string()
  .trim()
  .datetime({ offset: true, message: "Interview datetime must be a valid ISO datetime" })
  .refine((value) => new Date(value).getTime() > Date.now(), "Interview datetime must be in the future");

const localDateTime = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Interview datetime must be a valid local datetime")
  .refine((value) => new Date(value).getTime() > Date.now(), "Interview datetime must be in the future");

const createInterviewBodySchema = z
  .object({
    applicationId: z.coerce.number().int().positive().optional(),
    application_id: z.coerce.number().int().positive().optional(),
    interviewerId: z.coerce.number().int().positive().optional(),
    interviewer_id: z.coerce.number().int().positive().optional(),
    interviewerName: z.string().trim().min(2).max(255).optional(),
    interviewer_name: z.string().trim().min(2).max(255).optional(),
    interviewDateTime: z.union([futureDateTime, localDateTime]).optional(),
    interview_datetime: z.union([futureDateTime, localDateTime]).optional(),
    mode: z.enum(["online", "offline"]).default("online"),
    meetLink: z.preprocess(emptyToUndefined, z.string().trim().url("Meet link must be a valid URL").optional()),
    meet_link: z.preprocess(emptyToUndefined, z.string().trim().url("Meet link must be a valid URL").optional()),
    location: z.preprocess(emptyToUndefined, z.string().trim().max(255).optional()),
    notes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  })
  .refine((body) => body.applicationId || body.application_id, {
    path: ["applicationId"],
    message: "applicationId is required",
  })
  .refine((body) => body.interviewerName || body.interviewer_name || body.interviewerId || body.interviewer_id, {
    path: ["interviewerId"],
    message: "interviewerId or interviewerName is required",
  })
  .refine((body) => body.interviewDateTime || body.interview_datetime, {
    path: ["interview_datetime"],
    message: "interview_datetime is required",
  });

export const createInterviewSchema = z.object({
  body: createInterviewBodySchema,
  query: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
});

const updateInterviewBodySchema = z.object({
  interviewerId: z.coerce.number().int().positive().optional().nullable(),
  interviewer_id: z.coerce.number().int().positive().optional().nullable(),
  interviewerName: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(255).optional()),
  interviewer_name: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(255).optional()),
  interviewDateTime: z.union([futureDateTime, localDateTime]).optional(),
  interview_datetime: z.union([futureDateTime, localDateTime]).optional(),
  mode: z.enum(["online", "offline"]).optional(),
  meetLink: z.preprocess(emptyToUndefined, z.string().trim().url("Meet link must be a valid URL").optional()),
  meet_link: z.preprocess(emptyToUndefined, z.string().trim().url("Meet link must be a valid URL").optional()),
  location: z.preprocess(emptyToUndefined, z.string().trim().max(255).optional()),
  notes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

export const updateInterviewSchema = z.object({
  body: updateInterviewBodySchema,
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

export const submitEvaluationSchema = z.object({
  body: z.object({
    rating: z.coerce.number().int().min(1, "Rating must be between 1 and 5").max(5, "Rating must be between 1 and 5"),
    strengths: z.string().trim().max(3000).optional().nullable(),
    weaknesses: z.string().trim().max(3000).optional().nullable(),
    notes: z.string().trim().max(3000).optional().nullable(),
    recommendation: z.preprocess(
      (v) => (v === "" ? null : v),
      z.enum(["strong_hire", "hire", "no_hire", "strong_no_hire"]).nullable().optional()
    ),
  }),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

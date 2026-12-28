import { z } from "zod";

export const sendMessageSchema = z.object({
  body: z.object({
    receiverCandidateId: z.coerce.number().int().positive("receiverCandidateId must be a positive integer"),
    subject: z.string().trim().min(1, "Subject is required").max(255, "Subject must be 255 characters or less"),
    content: z.string().trim().min(1, "Content is required").max(5000, "Content must be 5000 characters or less"),
    jobPostId: z.coerce.number().int().positive().optional().nullable(),
    applicationId: z.coerce.number().int().positive().optional().nullable(),
  }),
  query: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
});

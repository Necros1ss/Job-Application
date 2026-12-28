import { request } from "./client";

export const notificationsApi = {
  createStreamTicket: () => request("/notifications/ticket", { method: "POST" }),
};

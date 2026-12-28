import { userRepository } from "../repositories/userRepository.js";

const mapProfile = (row) => {
  const roleName =
    row.role === "recruiter"
      ? row.company_name || ""
      : row.role === "hr_manager"
        ? row.hr_manager_name || row.login_name || ""
        : row.role === "interviewer"
          ? row.interviewer_name || row.login_name || ""
          : row.role === "admin"
            ? row.login_name || "Admin"
            : row.candidate_name || "";

  const roleEmail =
    row.role === "recruiter"
      ? row.recruiter_email || row.login_name
      : row.role === "hr_manager"
        ? row.hr_manager_email || row.login_name
        : row.role === "interviewer"
          ? row.interviewer_email || row.login_name
          : row.candidate_email || row.login_name;

  const rolePhone =
    row.role === "recruiter"
      ? row.recruiter_phone || ""
      : row.role === "hr_manager"
        ? row.hr_manager_phone || ""
        : row.role === "interviewer"
          ? row.interviewer_phone || ""
          : row.candidate_phone || "";

  return {
    id: row.id,
    name: roleName,
    full_name: row.role === "recruiter" ? row.recruiter_name || row.company_name || "" : roleName,
    company_name: row.role === "recruiter" ? row.company_name || "" : "",
    email: roleEmail,
    phone: rolePhone,
    address: row.role === "recruiter" ? row.recruiter_address || "" : row.address || "",
    website: row.role === "recruiter" ? row.recruiter_website || "" : "",
    linkedin: row.role === "recruiter" ? row.recruiter_linkedin || "" : "",
    industry: row.role === "recruiter" ? row.recruiter_industry || "" : "",
    company_size: row.role === "recruiter" ? row.recruiter_company_size || "" : "",
    tax_code: row.role === "recruiter" ? row.recruiter_tax_code || "" : "",
    description: row.role === "recruiter" ? row.recruiter_description || "" : "",
    avatarFileName: row.role === "recruiter" ? "" : row.avatar_file_name || "",
    logoFileName: row.role === "recruiter" ? row.logo_file_name || "" : "",
    dob: row.role === "recruiter" ? "" : row.candidate_dob || "",
    experience: row.role === "recruiter" ? "" : row.experience || "",
    job_type: row.role === "recruiter" ? "" : row.job_type || "",
    skills: row.role === "recruiter" ? [] : row.skills || [],
    notificationPreferences: row.notification_preferences || {},
    role: row.role,
  };
};

export const userService = {
  getProfile: async (id) => {
    const row = await userRepository.findFullProfileById(id);
    if (!row) throw new Error("User not found");
    return mapProfile(row);
  },

  updateProfile: async (id, data) => {
    const user = await userRepository.findFullProfileById(id);
    if (!user) throw new Error("User not found");

    if (user.role === "recruiter") {
      await userRepository.updateRecruiter(id, {
        company_name: data.company_name || data.name,
        phone: data.phone,
        address: data.address || data.location,
        website: data.website,
        linkedin: data.linkedin,
        industry: data.industry,
        company_size: data.company_size,
        tax_code: data.tax_code,
        description: data.description,
      });
    } else if (user.role === "candidate") {
      await userRepository.updateCandidate(id, {
        name: data.name,
        phone: data.phone,
        address: data.address || data.location,
        dob: data.dob,
        skills: Array.isArray(data.skills) ? data.skills : null,
        experience: data.experience,
        job_type: data.job_type || data.jobType,
      });
    } else {
      const error = new Error("Profile update is only supported for candidate and recruiter accounts");
      error.status = 403;
      throw error;
    }

    return await userService.getProfile(id);
  },

  uploadAvatar: async (id, role, fileData) => {
    if (role !== "recruiter" && role !== "candidate") {
      const error = new Error("Avatar upload is only supported for candidate and recruiter accounts");
      error.status = 403;
      throw error;
    }
    const previous = await userRepository.findFullProfileById(id);
    const oldFileName = role === "recruiter" ? previous?.logo_file_name : previous?.avatar_file_name;
    await userRepository.updateAvatar(id, role, fileData);
    const profile = await userService.getProfile(id);
    return { profile, oldFileName };
  },

  updateNotificationPreferences: async (id, preferences) => {
    const allowedKeys = new Set(["newApplication", "interviewReminder", "statusChanged", "newMessage"]);
    const normalized = {};
    for (const [key, value] of Object.entries(preferences)) {
      if (allowedKeys.has(key) && typeof value === "boolean") {
        normalized[key] = value;
      }
    }
    return await userRepository.updateNotificationPreferences(id, normalized);
  },

  deleteAccount: async (id) => {
    const deleted = await userRepository.deleteUser(id);
    if (!deleted) throw new Error("User not found");
    return true;
  },
};

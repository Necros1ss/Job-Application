import { useCallback, useEffect, useState } from 'react';
import { applicationsApi, interviewsApi, messagesApi } from '../../../lib/api/index';
import { formatMessageTime } from '../../../utils/format';
import { showError, showSuccess } from '../../../utils/toast';

export const STATUS_OPTIONS = [
  { value: 'applied', label: 'New Application', color: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  { value: 'reviewed', label: 'Under Review', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'scheduled_interview', label: 'Scheduled Interview', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  { value: 'offer', label: 'Offer Sent', color: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  { value: 'accepted', label: 'Accepted', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'declined', label: 'Declined', color: 'bg-slate-50 text-slate-700 border-slate-200' },
  { value: 'rejected', label: 'Rejected', color: 'bg-red-50 text-red-700 border-red-200' },
];

export const REJECTION_REASONS = [
  'Skill mismatch',
  'English not sufficient',
  'Experience not enough',
  'No longer hiring',
  'Other',
];

export const DEFAULT_REJECTION_TEMPLATES = {
  'Skill mismatch': 'Thank you for your time and interest. At this stage, we are moving forward with candidates whose experience is a closer match to the role.',
  'English not sufficient': 'Thank you for applying. After reviewing your application, we will not be progressing because the role requires a stronger level of English communication.',
  'Experience not enough': 'Thank you for your application. We appreciate your interest, but we are moving forward with candidates who have more relevant experience for this role.',
  'No longer hiring': 'Thank you for applying. This position is no longer open, so we will not be proceeding further.',
  Other: 'Thank you for your application. After careful review, we will not be moving forward at this time. We appreciate your interest and wish you success in your job search.',
};

const STATUS_VALUES = new Set(STATUS_OPTIONS.map((o) => o.value));

const INITIAL_SCHEDULE_FORM = {
  interviewDateTime: '',
  interviewerId: '',
  interviewerName: '',
  mode: 'online',
  meetLink: '',
  location: '',
  notes: '',
};

const extractAiScreening = (data) => {
  const score = data?.aiScore ?? data?.ai_score;
  const recommendation = data?.aiRecommendation || data?.ai_recommendation;
  if ((score === null || score === undefined) && !recommendation) return null;
  const strengths = data?.aiStrengths || data?.ai_strengths;
  const weaknesses = data?.aiWeaknesses || data?.ai_weaknesses;
  return {
    score: score ?? 0,
    recommendation: recommendation || 'maybe',
    summary: data?.aiSummary || data?.ai_summary || '',
    strengths: Array.isArray(strengths) ? strengths : [],
    weaknesses: Array.isArray(weaknesses) ? weaknesses : [],
    screenedAt: data?.aiScreenedAt || data?.ai_screened_at || null,
  };
};

const getPreviewBlob = (fileBlob, fileName) =>
  /\.pdf$/i.test(fileName || '') || fileBlob.type === 'application/pdf'
    ? new Blob([fileBlob], { type: 'application/pdf' })
    : fileBlob;

export const useApplicationDetail = (applicationId, candidate) => {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [activeModal, setActiveModal] = useState(null);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [rating, setRating] = useState(null);
  const [notes, setNotes] = useState([]);
  const [events, setEvents] = useState([]);
  const [newNote, setNewNote] = useState('');
  const [isSavingRating, setIsSavingRating] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [aiScreening, setAiScreening] = useState(null);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [interviewers, setInterviewers] = useState([]);
  const [isLoadingInterviewers, setIsLoadingInterviewers] = useState(false);
  const [evaluations, setEvaluations] = useState([]);
  const [scheduleForm, setScheduleForm] = useState(INITIAL_SCHEDULE_FORM);
  const [rejectForm, setRejectForm] = useState({
    reason: REJECTION_REASONS[0],
    emailBody: DEFAULT_REJECTION_TEMPLATES[REJECTION_REASONS[0]],
  });
  const [offerForm, setOfferForm] = useState({ subject: '', content: '' });
  const [messageForm, setMessageForm] = useState({ subject: '', content: '' });

  const applyDetailResponse = useCallback((response) => {
    setDetail(response || null);
    setRating(response?.rating ?? null);
    setNotes(Array.isArray(response?.notes) ? response.notes : []);
    setEvents(Array.isArray(response?.events) ? response.events : []);
    setAiScreening(extractAiScreening(response));
  }, []);

  const refreshWorkflow = useCallback(async () => {
    if (!applicationId) return;
    applyDetailResponse(await applicationsApi.getForRecruiter(applicationId));
  }, [applicationId, applyDetailResponse]);

  useEffect(() => {
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setPreviewError('');
    setAiError('');

    let isMounted = true;
    const loadDetail = async () => {
      if (!applicationId) {
        if (isMounted) setDetail(null);
        return;
      }
      try {
        setError('');
        const response = await applicationsApi.getForRecruiter(applicationId);
        if (isMounted) applyDetailResponse(response);

        const allInterviews = await interviewsApi.listForRecruiter().catch(() => []);
        const matchingInterviews = (Array.isArray(allInterviews) ? allInterviews : []).filter(
          (item) => Number(item.application_id) === Number(applicationId)
        );
        const evalResults = await Promise.all(
          matchingInterviews.map(async (item) => {
            try {
              const ev = await interviewsApi.getEvaluation(item.id);
              return ev ? { ...ev, interview_datetime: item.interview_datetime, interviewer_name: item.interviewer_name } : null;
            } catch {
              return null;
            }
          })
        );
        if (isMounted) {
          setEvaluations(evalResults.filter(Boolean));
        }
      } catch (loadError) {
        if (isMounted) {
          setDetail(null);
          setError(loadError.message || 'Failed to load application detail');
        }
      }
    };

    loadDetail();
    return () => {
      isMounted = false;
    };
  }, [applicationId, applyDetailResponse]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    if (activeModal !== 'schedule') return undefined;
    let isMounted = true;
    const loadInterviewers = async () => {
      try {
        setIsLoadingInterviewers(true);
        const rows = await interviewsApi.listInterviewers();
        if (isMounted) setInterviewers(Array.isArray(rows) ? rows : []);
      } catch (err) {
        if (isMounted) {
          setInterviewers([]);
          showError(err.message || 'Failed to load interviewers');
        }
      } finally {
        if (isMounted) setIsLoadingInterviewers(false);
      }
    };
    loadInterviewers();
    return () => {
      isMounted = false;
    };
  }, [activeModal]);

  const source = detail
    ? {
        ...candidate,
        id: detail.id,
        candidateId: detail.candidateId || detail.candidate_id,
        jobPostId: detail.jobPostId || detail.job_post_id,
        applicationDate: detail.applicationDate || detail.applied_at,
        status: detail.status,
        name: detail.candidateName || detail.candidate_name || candidate?.name,
        email: detail.candidateEmail || detail.candidate_email || candidate?.email,
        phone: detail.candidatePhone || detail.candidate_phone || candidate?.phone,
        jobTitle: detail.jobTitle || detail.job_title || candidate?.jobTitle,
        cvFileName: detail.cvFileName || detail.cv_file_name,
        coverLetter: detail.coverLetter ?? detail.cover_letter ?? '',
      }
    : candidate;

  const candidateName = source?.name || 'Unknown Candidate';
  const candidateJobTitle = source?.jobTitle || 'Unknown Position';
  const candidateEmail = source?.email || 'No email available';
  const candidatePhone = source?.phone || 'No phone available';
  const candidateAppliedDate = formatMessageTime(source?.applicationDate) || 'N/A';
  const normalizedStatus = (source?.status || 'applied').toLowerCase();
  const candidateStatus = STATUS_VALUES.has(normalizedStatus) ? normalizedStatus : 'applied';
  const cvFileName = source?.cvFileName || 'No CV attached';
  const canPreviewCv = Boolean(source?.id && source?.cvFileName);
  const currentStatusMeta = STATUS_OPTIONS.find((o) => o.value === candidateStatus) || STATUS_OPTIONS[0];
  const isBusy = isUpdatingStatus || previewLoading;

  const applyOptimisticStatus = async (runner, optimisticStatus, successMessage) => {
    if (!source?.id) return;
    const previousStatus = candidateStatus;
    setIsUpdatingStatus(true);
    setError('');
    setDetail((prev) => (prev ? { ...prev, status: optimisticStatus } : prev));
    try {
      const response = await runner();
      setDetail((prev) => (prev ? { ...prev, status: response?.status || optimisticStatus } : prev));
      await refreshWorkflow();
      showSuccess(successMessage);
    } catch (err) {
      setDetail((prev) => (prev ? { ...prev, status: previousStatus } : prev));
      showError(err.message || 'Failed to update status');
      throw err;
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleStatusChange = async (nextStatus) => {
    if (!source?.id || nextStatus === candidateStatus) return;
    if (nextStatus === 'scheduled_interview') return setActiveModal('schedule');
    if (nextStatus === 'rejected') return setActiveModal('reject');
    if (nextStatus === 'offer') {
      setOfferForm({
        subject: `Offer - ${candidateJobTitle}`,
        content: `Hi ${candidateName},\n\nWe are pleased to extend you an offer for the ${candidateJobTitle} position. Please review the details and let us know if you have any questions.\n\nBest regards,`,
      });
      return setActiveModal('offer');
    }
    await applyOptimisticStatus(
      () => applicationsApi.updateStatus(source.id, nextStatus),
      nextStatus,
      'Status updated successfully'
    );
  };

  const handleRatingChange = async (nextRating) => {
    if (!source?.id) return;
    try {
      setIsSavingRating(true);
      const updated = await applicationsApi.updateRating(source.id, nextRating);
      setRating(updated.rating);
      showSuccess('Rating updated');
      await refreshWorkflow();
    } catch (err) {
      showError(err.message || 'Failed to update rating');
    } finally {
      setIsSavingRating(false);
    }
  };

  const handleAddNote = async () => {
    const note = newNote.trim();
    if (!source?.id || !note) return;
    try {
      setIsSavingNote(true);
      const created = await applicationsApi.addNote(source.id, { note });
      setNotes((current) => [created, ...current]);
      setNewNote('');
      showSuccess('Note saved');
      await refreshWorkflow();
    } catch (err) {
      showError(err.message || 'Failed to save note');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handlePreviewCv = async () => {
    if (!source?.id) return;
    try {
      setPreviewLoading(true);
      setPreviewError('');
      const fileBlob = await applicationsApi.getRecruiterCvFile(source.id);
      const nextUrl = URL.createObjectURL(getPreviewBlob(fileBlob, cvFileName));
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(nextUrl);
    } catch (loadError) {
      setPreviewError(loadError.message || 'Unable to preview CV');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownloadCv = async () => {
    if (!source?.id) return;
    try {
      const fileBlob = await applicationsApi.getRecruiterCvFile(source.id);
      const downloadUrl = URL.createObjectURL(fileBlob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = cvFileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);
      showSuccess('CV downloaded');
    } catch (loadError) {
      setPreviewError(loadError.message || 'Unable to download CV');
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (!source?.id || !canPreviewCv) return;
    try {
      setAiAnalyzing(true);
      setAiError('');
      const result = await applicationsApi.analyzeAiScreening(source.id);
      setAiScreening({ ...result, screenedAt: result?.screenedAt || new Date().toISOString() });
      await refreshWorkflow();
      showSuccess('AI screening completed');
    } catch (err) {
      const message = err.message || 'Failed to analyze CV with AI';
      setAiError(message);
      showError(message);
    } finally {
      setAiAnalyzing(false);
    }
  };

  const openMessageModal = () => {
    if (!source?.candidateId) return;
    setMessageForm({
      subject: `Regarding your application for ${candidateJobTitle}`,
      content: `Hi ${candidateName},\n\nI am reaching out regarding your application for ${candidateJobTitle}.`,
    });
    setActiveModal('message');
  };

  const handleScheduleSubmit = async (event) => {
    event.preventDefault();
    if (!source?.id) return;
    if (!scheduleForm.interviewerId && !scheduleForm.interviewerName.trim()) {
      showError('Please select an interviewer account or enter a manual interviewer name.');
      return;
    }
    const selectedInterviewer = interviewers.find((item) => String(item.id) === String(scheduleForm.interviewerId));
    await applyOptimisticStatus(
      () =>
        interviewsApi.create({
          applicationId: source.id,
          interviewerId: scheduleForm.interviewerId ? Number(scheduleForm.interviewerId) : undefined,
          interviewerName: selectedInterviewer?.name || scheduleForm.interviewerName.trim(),
          interviewDateTime: scheduleForm.interviewDateTime,
          mode: scheduleForm.mode,
          meetLink: scheduleForm.mode === 'online' ? scheduleForm.meetLink.trim() : '',
          location: scheduleForm.mode === 'offline' ? scheduleForm.location.trim() : '',
          notes: scheduleForm.notes,
        }),
      'scheduled_interview',
      'Interview scheduled successfully'
    );
    setActiveModal(null);
    setScheduleForm(INITIAL_SCHEDULE_FORM);
  };

  const handleRejectSubmit = async (event) => {
    event.preventDefault();
    if (!source?.id) return;
    const reason = rejectForm.reason.trim();
    const emailBody = rejectForm.emailBody.trim();
    if (reason.length < 3) {
      showError('Rejection reason must be at least 3 characters.');
      return;
    }
    if (emailBody.length < 20) {
      showError('Rejection email body must be at least 20 characters.');
      return;
    }
    await applyOptimisticStatus(
      () => applicationsApi.reject(source.id, { reason, emailBody }),
      'rejected',
      'Application rejected successfully'
    );
    setActiveModal(null);
  };

  const handleOfferSubmit = async (event) => {
    event.preventDefault();
    if (!source?.id || !offerForm.subject.trim() || !offerForm.content.trim()) return;
    try {
      setIsSendingMessage(true);
      await applicationsApi.offer(source.id, {
        subject: offerForm.subject.trim(),
        content: offerForm.content.trim(),
      });
      setActiveModal(null);
      setDetail((prev) => (prev ? { ...prev, status: 'offer' } : prev));
      await refreshWorkflow();
      showSuccess('Offer sent and status updated');
    } catch (err) {
      showError(err.message || 'Failed to send offer');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleMessageSubmit = async (event) => {
    event.preventDefault();
    if (!source?.id || !source?.candidateId) return;
    const subject = messageForm.subject.trim();
    const content = messageForm.content.trim();
    if (!subject || !content) return;
    try {
      setIsSendingMessage(true);
      await messagesApi.send({
        receiverCandidateId: source.candidateId,
        subject,
        content,
        jobPostId: source.jobPostId,
        applicationId: source.id,
      });
      setActiveModal(null);
      await refreshWorkflow();
      showSuccess('Message sent to candidate');
    } catch (err) {
      showError(err.message || 'Failed to send message');
    } finally {
      setIsSendingMessage(false);
    }
  };

  return {
    source, error, previewUrl, previewLoading, previewError,
    isUpdatingStatus, activeModal, setActiveModal, isSendingMessage,
    rating, notes, events, newNote, setNewNote,
    isSavingRating, isSavingNote, aiScreening, aiAnalyzing, aiError,
    interviewers, isLoadingInterviewers, evaluations,
    scheduleForm, setScheduleForm, rejectForm, setRejectForm,
    offerForm, setOfferForm, messageForm, setMessageForm,
    candidateName, candidateJobTitle, candidateEmail, candidatePhone,
    candidateAppliedDate, candidateStatus, cvFileName, canPreviewCv,
    currentStatusMeta, isBusy,
    handleStatusChange, handleRatingChange, handleAddNote,
    handlePreviewCv, handleDownloadCv, handleAnalyzeWithAi,
    openMessageModal, handleScheduleSubmit, handleRejectSubmit,
    handleOfferSubmit, handleMessageSubmit,
  };
};

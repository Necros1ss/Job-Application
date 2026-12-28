import PropTypes from 'prop-types';
import { useNavigate, useParams } from 'react-router-dom';
import { FaArrowLeft } from 'react-icons/fa';
import CandidateHeader from './components/CandidateHeader';
import CvPreviewPanel from './components/CvPreviewPanel';
import AiScreeningCard from './components/AiScreeningCard';
import NotesTimeline from './components/NotesTimeline';
import ActionModals from './components/ActionModals';
import {
  DEFAULT_REJECTION_TEMPLATES,
  REJECTION_REASONS,
  STATUS_OPTIONS,
  useApplicationDetail,
} from './components/useApplicationDetail';

const ApplicationDetail = ({ onBack, candidate }) => {
  const { id: routeId } = useParams();
  const navigate = useNavigate();
  const applicationId = candidate?.id ?? routeId;
  const vm = useApplicationDetail(applicationId, candidate);
  const handleBack = () => (onBack ? onBack() : navigate('/recruiter/application'));

  return (
    <div className="min-h-screen bg-gray-50 p-6 relative">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={handleBack}
            className="flex items-center gap-2 text-gray-500 hover:text-emerald-600 font-medium transition-colors"
          >
            <FaArrowLeft size={18} />
            Back to Applications
          </button>
        </div>

        {(vm.error || vm.previewError) && (
          <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-xl text-red-600 text-sm">
            {vm.error || vm.previewError}
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-6">
          <div className="flex-[3] flex flex-col gap-4">
            <CvPreviewPanel
              cvFileName={vm.cvFileName}
              coverLetter={vm.source?.coverLetter}
              canPreviewCv={vm.canPreviewCv}
              isBusy={vm.isBusy}
              previewUrl={vm.previewUrl}
              previewLoading={vm.previewLoading}
              previewError={vm.previewError}
              onPreviewCv={vm.handlePreviewCv}
              onDownloadCv={vm.handleDownloadCv}
            />
            <AiScreeningCard
              canPreviewCv={vm.canPreviewCv}
              aiScreening={vm.aiScreening}
              aiAnalyzing={vm.aiAnalyzing}
              aiError={vm.aiError}
              onAnalyze={vm.handleAnalyzeWithAi}
            />
            {vm.evaluations.length > 0 && (
              <div className="bg-white p-6 rounded-2xl border border-gray-200 space-y-4">
                <h3 className="font-semibold text-gray-800">Interview Evaluations</h3>
                {vm.evaluations.map((ev, idx) => (
                  <div key={ev.id || idx} className="rounded-xl border border-gray-100 bg-gray-50 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-gray-900">
                        {ev.interviewer_name || 'Interviewer'}
                      </span>
                      <div className="flex items-center gap-2">
                        {ev.rating != null && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                            {ev.rating}/5 ★
                          </span>
                        )}
                        {ev.recommendation && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold uppercase text-emerald-800">
                            {String(ev.recommendation).replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                    </div>
                    {ev.strengths && (
                      <p className="text-xs text-gray-700"><span className="font-semibold">Strengths:</span> {ev.strengths}</p>
                    )}
                    {ev.weaknesses && (
                      <p className="text-xs text-gray-700"><span className="font-semibold">Weaknesses:</span> {ev.weaknesses}</p>
                    )}
                    {(ev.comments || ev.feedback || ev.notes) && (
                      <p className="text-xs text-gray-600 whitespace-pre-line">{ev.comments || ev.feedback || ev.notes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex-[2] flex flex-col gap-5">
            <CandidateHeader
              candidateName={vm.candidateName}
              candidateJobTitle={vm.candidateJobTitle}
              candidateEmail={vm.candidateEmail}
              candidatePhone={vm.candidatePhone}
              candidateAppliedDate={vm.candidateAppliedDate}
              candidateStatus={vm.candidateStatus}
              statusOptions={STATUS_OPTIONS}
              currentStatusMeta={vm.currentStatusMeta}
              rating={vm.rating}
              isBusy={vm.isBusy}
              isUpdatingStatus={vm.isUpdatingStatus}
              isSavingRating={vm.isSavingRating}
              onStatusChange={vm.handleStatusChange}
              onRatingChange={vm.handleRatingChange}
              onOpenScheduleModal={() => vm.setActiveModal('schedule')}
              onOpenMessageModal={vm.openMessageModal}
              onOpenRejectModal={() => vm.setActiveModal('reject')}
            />
            <NotesTimeline
              events={vm.events}
              notes={vm.notes}
              newNote={vm.newNote}
              isSavingNote={vm.isSavingNote}
              onNewNoteChange={vm.setNewNote}
              onAddNote={vm.handleAddNote}
            />
          </div>
        </div>
      </div>

      <ActionModals
        showScheduleModal={vm.activeModal === 'schedule'}
        showRejectModal={vm.activeModal === 'reject'}
        showOfferModal={vm.activeModal === 'offer'}
        showMessageModal={vm.activeModal === 'message'}
        scheduleForm={vm.scheduleForm}
        setScheduleForm={vm.setScheduleForm}
        interviewers={vm.interviewers}
        isLoadingInterviewers={vm.isLoadingInterviewers}
        rejectForm={vm.rejectForm}
        setRejectForm={vm.setRejectForm}
        rejectionReasons={REJECTION_REASONS}
        defaultRejectionTemplates={DEFAULT_REJECTION_TEMPLATES}
        offerForm={vm.offerForm}
        setOfferForm={vm.setOfferForm}
        messageForm={vm.messageForm}
        setMessageForm={vm.setMessageForm}
        isUpdatingStatus={vm.isUpdatingStatus}
        isSendingMessage={vm.isSendingMessage}
        onCloseSchedule={() => vm.setActiveModal(null)}
        onCloseReject={() => vm.setActiveModal(null)}
        onCloseOffer={() => vm.setActiveModal(null)}
        onCloseMessage={() => vm.setActiveModal(null)}
        onScheduleSubmit={vm.handleScheduleSubmit}
        onRejectSubmit={vm.handleRejectSubmit}
        onOfferSubmit={vm.handleOfferSubmit}
        onMessageSubmit={vm.handleMessageSubmit}
      />
    </div>
  );
};

ApplicationDetail.propTypes = {
  onBack: PropTypes.func,
  candidate: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    candidateId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    jobPostId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    applicationDate: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
    status: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    phone: PropTypes.string,
    jobTitle: PropTypes.string,
    cvFileName: PropTypes.string,
    coverLetter: PropTypes.string,
  }),
};

export default ApplicationDetail;

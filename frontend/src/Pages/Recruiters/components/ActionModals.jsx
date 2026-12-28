import PropTypes from 'prop-types';

const ModalShell = ({ title, subtitle, onClose, children }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
    <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden">
      <div className="p-5 border-b border-gray-100 flex items-center justify-between">
        <div>
          <h3 className="text-xl font-bold text-gray-900">{title}</h3>
          <p className="text-sm text-gray-500">{subtitle}</p>
        </div>
        <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl leading-none">
          ×
        </button>
      </div>
      {children}
    </div>
  </div>
);

ModalShell.propTypes = {
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  onClose: PropTypes.func.isRequired,
  children: PropTypes.node.isRequired,
};

const ActionModals = ({
  showScheduleModal,
  showRejectModal,
  showOfferModal,
  showMessageModal,
  scheduleForm,
  setScheduleForm,
  interviewers,
  isLoadingInterviewers,
  rejectForm,
  setRejectForm,
  rejectionReasons,
  defaultRejectionTemplates,
  offerForm,
  setOfferForm,
  messageForm,
  setMessageForm,
  isUpdatingStatus,
  isSendingMessage,
  onCloseSchedule,
  onCloseReject,
  onCloseOffer,
  onCloseMessage,
  onScheduleSubmit,
  onRejectSubmit,
  onOfferSubmit,
  onMessageSubmit,
}) => (
  <>
    {showScheduleModal && (
      <ModalShell
        title="Schedule Interview"
        subtitle="Create an interview slot for this candidate."
        onClose={onCloseSchedule}
      >
        <form onSubmit={onScheduleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">Interview Date & Time</span>
              <input
                type="datetime-local"
                required
                value={scheduleForm.interviewDateTime}
                onChange={(e) => setScheduleForm((prev) => ({ ...prev, interviewDateTime: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">Interviewer</span>
              <select
                value={scheduleForm.interviewerId}
                disabled={isLoadingInterviewers}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const selected = interviewers.find((item) => String(item.id) === String(nextId));
                  setScheduleForm((prev) => ({
                    ...prev,
                    interviewerId: nextId,
                    interviewerName: selected?.name || '',
                  }));
                }}
                className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
              >
                <option value="">Manual interviewer name</option>
                {interviewers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.email})
                  </option>
                ))}
              </select>
              {!scheduleForm.interviewerId && (
                <input
                  type="text"
                  value={scheduleForm.interviewerName}
                  onChange={(e) => setScheduleForm((prev) => ({ ...prev, interviewerName: e.target.value }))}
                  className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
                  placeholder="HR / Hiring Manager name"
                />
              )}
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">Mode</span>
              <select
                value={scheduleForm.mode}
                onChange={(e) => setScheduleForm((prev) => ({ ...prev, mode: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
              >
                <option value="online">Online</option>
                <option value="offline">Offline</option>
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">Location / Link</span>
              <input
                type="text"
                value={scheduleForm.mode === 'online' ? scheduleForm.meetLink : scheduleForm.location}
                onChange={(e) => {
                  const value = e.target.value;
                  setScheduleForm((prev) =>
                    scheduleForm.mode === 'online' ? { ...prev, meetLink: value } : { ...prev, location: value }
                  );
                }}
                className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
                placeholder={scheduleForm.mode === 'online' ? 'Enter meeting URL (optional)' : 'Interview location'}
              />
            </label>
          </div>

          <label className="block">
            <span className="text-sm font-semibold text-gray-700">Email Content / Notes</span>
            <textarea
              rows="4"
              required
              value={scheduleForm.notes}
              onChange={(e) => setScheduleForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200 resize-none"
              placeholder="This text will be sent to the candidate as the interview email content..."
            />
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onCloseSchedule} className="px-5 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200">
              Cancel
            </button>
            <button type="submit" disabled={isUpdatingStatus} className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:bg-gray-300">
              {isUpdatingStatus ? 'Saving...' : 'Save Interview'}
            </button>
          </div>
        </form>
      </ModalShell>
    )}

    {showRejectModal && (
      <ModalShell
        title="Reject Application"
        subtitle="Choose a reason and edit the rejection email before sending."
        onClose={onCloseReject}
      >
        <form onSubmit={onRejectSubmit} className="p-5 space-y-4">
          <label className="block">
            <span className="text-sm font-semibold text-gray-700">Reason</span>
            <select
              value={rejectForm.reason}
              onChange={(e) => {
                const reason = e.target.value;
                setRejectForm((prev) => ({
                  ...prev,
                  reason,
                  emailBody: defaultRejectionTemplates[reason] || prev.emailBody,
                }));
              }}
              className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
            >
              {rejectionReasons.map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-gray-700">Email Template</span>
            <textarea
              rows="7"
              value={rejectForm.emailBody}
              onChange={(e) => setRejectForm((prev) => ({ ...prev, emailBody: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200 resize-none"
            />
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onCloseReject} className="px-5 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200">
              Cancel
            </button>
            <button type="submit" disabled={isUpdatingStatus} className="px-5 py-2.5 rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 disabled:bg-gray-300">
              {isUpdatingStatus ? 'Saving...' : 'Reject & Send Email'}
            </button>
          </div>
        </form>
      </ModalShell>
    )}

    {showOfferModal && (
      <ModalShell
        title="Send Offer"
        subtitle="Move this application to Offer status so the candidate can accept or decline."
        onClose={onCloseOffer}
      >
        <form onSubmit={onOfferSubmit} className="p-5 space-y-4">
          <label className="block">
            <span className="text-sm font-semibold text-gray-700">Subject</span>
            <input
              type="text"
              required
              value={offerForm.subject}
              onChange={(e) => setOfferForm((prev) => ({ ...prev, subject: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
              placeholder="Offer subject"
            />
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-gray-700">Email Body</span>
            <textarea
              rows="10"
              required
              value={offerForm.content}
              onChange={(e) => setOfferForm((prev) => ({ ...prev, content: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200 resize-none"
              placeholder="Write the offer email..."
            />
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onCloseOffer} className="px-5 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200">
              Cancel
            </button>
            <button type="submit" disabled={isSendingMessage} className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:bg-gray-300">
              {isSendingMessage ? 'Sending...' : 'Send Offer'}
            </button>
          </div>
        </form>
      </ModalShell>
    )}

    {showMessageModal && (
      <ModalShell
        title="Send Message"
        subtitle="This message will appear in the candidate inbox."
        onClose={onCloseMessage}
      >
        <form onSubmit={onMessageSubmit} className="p-5 space-y-4">
          <label className="block">
            <span className="text-sm font-semibold text-gray-700">Subject</span>
            <input
              type="text"
              required
              value={messageForm.subject}
              onChange={(e) => setMessageForm((prev) => ({ ...prev, subject: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
              placeholder="Write a short subject"
            />
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-gray-700">Message</span>
            <textarea
              rows="8"
              required
              value={messageForm.content}
              onChange={(e) => setMessageForm((prev) => ({ ...prev, content: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200 resize-none"
              placeholder="Type your message to the candidate..."
            />
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onCloseMessage} className="px-5 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200">
              Cancel
            </button>
            <button type="submit" disabled={isSendingMessage} className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:bg-gray-300">
              {isSendingMessage ? 'Sending...' : 'Send Message'}
            </button>
          </div>
        </form>
      </ModalShell>
    )}
  </>
);

ActionModals.propTypes = {
  showScheduleModal: PropTypes.bool.isRequired,
  showRejectModal: PropTypes.bool.isRequired,
  showOfferModal: PropTypes.bool.isRequired,
  showMessageModal: PropTypes.bool.isRequired,
  scheduleForm: PropTypes.object.isRequired,
  setScheduleForm: PropTypes.func.isRequired,
  interviewers: PropTypes.array.isRequired,
  isLoadingInterviewers: PropTypes.bool.isRequired,
  rejectForm: PropTypes.object.isRequired,
  setRejectForm: PropTypes.func.isRequired,
  rejectionReasons: PropTypes.arrayOf(PropTypes.string).isRequired,
  defaultRejectionTemplates: PropTypes.object.isRequired,
  offerForm: PropTypes.object.isRequired,
  setOfferForm: PropTypes.func.isRequired,
  messageForm: PropTypes.object.isRequired,
  setMessageForm: PropTypes.func.isRequired,
  isUpdatingStatus: PropTypes.bool.isRequired,
  isSendingMessage: PropTypes.bool.isRequired,
  onCloseSchedule: PropTypes.func.isRequired,
  onCloseReject: PropTypes.func.isRequired,
  onCloseOffer: PropTypes.func.isRequired,
  onCloseMessage: PropTypes.func.isRequired,
  onScheduleSubmit: PropTypes.func.isRequired,
  onRejectSubmit: PropTypes.func.isRequired,
  onOfferSubmit: PropTypes.func.isRequired,
  onMessageSubmit: PropTypes.func.isRequired,
};

export default ActionModals;

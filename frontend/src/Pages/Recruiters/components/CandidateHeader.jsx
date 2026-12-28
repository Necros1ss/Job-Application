import PropTypes from 'prop-types';
import {
  FaCheckCircle,
  FaEnvelope,
  FaMailBulk,
  FaRegCalendarAlt,
} from 'react-icons/fa';

const AVATAR_COLORS = [
  'bg-emerald-100 text-emerald-700',
  'bg-blue-100 text-blue-700',
  'bg-purple-100 text-purple-700',
  'bg-orange-100 text-orange-700',
  'bg-pink-100 text-pink-700',
  'bg-teal-100 text-teal-700',
];

const OFFER_DISABLED_STATUSES = new Set(['offer', 'accepted', 'declined', 'rejected']);
const TERMINAL_STATUSES = new Set(['accepted', 'declined', 'rejected']);
const CANDIDATE_ONLY_STATUSES = new Set(['accepted', 'declined']);
const SCHEDULE_ALLOWED_STATUSES = new Set(['applied', 'reviewed', 'scheduled_interview']);

const getInitials = (name) => {
  if (!name || typeof name !== 'string') return 'NA';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const getAvatarColor = (name) => {
  const index = name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index];
};

const CandidateHeader = ({
  candidateName,
  candidateJobTitle,
  candidateEmail,
  candidatePhone,
  candidateAppliedDate,
  candidateStatus,
  statusOptions,
  currentStatusMeta,
  rating,
  isBusy,
  isUpdatingStatus,
  isSavingRating,
  onStatusChange,
  onRatingChange,
  onOpenScheduleModal,
  onOpenMessageModal,
  onOpenRejectModal,
}) => {
  const initials = getInitials(candidateName);
  const avatarColor = getAvatarColor(candidateName);

  return (
    <>
      <div className="bg-white p-6 rounded-2xl border border-gray-200">
        <div className="flex items-start gap-4 mb-5">
          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-bold ${avatarColor}`}>
            {initials}
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-800">{candidateName}</h2>
            <p className="text-sm text-emerald-600 font-medium mt-0.5">{candidateJobTitle}</p>
            <div className="mt-2 space-y-1 text-sm text-gray-500">
              <p>{candidateEmail}</p>
              {candidatePhone !== 'No phone available' && <p>{candidatePhone}</p>}
            </div>
          </div>
        </div>

        <div className="text-xs text-gray-400">Applied on {candidateAppliedDate}</div>

        <div className="mt-5 pt-5 border-t border-gray-100">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Application Status</label>
          <select
            value={candidateStatus}
            onChange={(e) => onStatusChange(e.target.value)}
            disabled={isBusy || TERMINAL_STATUSES.has(candidateStatus)}
            className={`w-full border rounded-xl px-4 py-2.5 font-semibold text-sm focus:ring-2 focus:ring-emerald-200 outline-none transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 ${currentStatusMeta.color} border-current`}
          >
            {statusOptions.map((opt) => (
              <option
                key={opt.value}
                value={opt.value}
                disabled={CANDIDATE_ONLY_STATUSES.has(opt.value)}
                className="text-gray-800 bg-white"
              >
                {opt.label}
              </option>
            ))}
          </select>
          {isUpdatingStatus && <p className="text-xs text-gray-400 mt-1">Updating...</p>}
        </div>

        <div className="mt-5 pt-5 border-t border-gray-100">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Recruiter Rating</label>
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                disabled={isSavingRating}
                onClick={() => onRatingChange(value)}
                className={`w-9 h-9 rounded-lg border text-sm font-bold ${
                  rating >= value
                    ? 'bg-amber-100 text-amber-700 border-amber-200'
                    : 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50'
                }`}
              >
                ★
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-gray-200">
        <h3 className="font-semibold text-gray-800 mb-3">Quick Actions</h3>
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onStatusChange('offer')}
            disabled={isBusy || OFFER_DISABLED_STATUSES.has(candidateStatus)}
            className="w-full flex items-center gap-3 px-4 py-2.5 bg-emerald-50 text-emerald-700 rounded-xl font-medium text-sm hover:bg-emerald-100 transition-colors disabled:opacity-60"
          >
            <FaCheckCircle size={16} />
            Send Offer
          </button>
          <button
            type="button"
            onClick={() => onStatusChange('reviewed')}
            disabled={isBusy || TERMINAL_STATUSES.has(candidateStatus) || candidateStatus === 'offer'}
            className="w-full flex items-center gap-3 px-4 py-2.5 bg-emerald-50 text-emerald-700 rounded-xl font-medium text-sm hover:bg-emerald-100 transition-colors disabled:opacity-60"
          >
            <FaMailBulk size={16} />
            Move to Under Review
          </button>
          <button
            type="button"
            onClick={onOpenScheduleModal}
            disabled={isBusy || !SCHEDULE_ALLOWED_STATUSES.has(candidateStatus)}
            className="w-full flex items-center gap-3 px-4 py-2.5 bg-blue-50 text-blue-700 rounded-xl font-medium text-sm hover:bg-blue-100 transition-colors disabled:opacity-60"
          >
            <FaRegCalendarAlt size={16} />
            Schedule Interview
          </button>
          <button
            type="button"
            onClick={onOpenMessageModal}
            disabled={isBusy}
            className="w-full flex items-center gap-3 px-4 py-2.5 bg-slate-50 text-slate-700 rounded-xl font-medium text-sm hover:bg-slate-100 transition-colors disabled:opacity-60"
          >
            <FaEnvelope size={16} />
            Send Message
          </button>
          <button
            type="button"
            onClick={onOpenRejectModal}
            disabled={isBusy || TERMINAL_STATUSES.has(candidateStatus)}
            className="w-full flex items-center gap-3 px-4 py-2.5 bg-red-50 text-red-600 rounded-xl font-medium text-sm hover:bg-red-100 transition-colors disabled:opacity-60"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            Reject Application
          </button>
        </div>
      </div>
    </>
  );
};

CandidateHeader.propTypes = {
  candidateName: PropTypes.string.isRequired,
  candidateJobTitle: PropTypes.string.isRequired,
  candidateEmail: PropTypes.string.isRequired,
  candidatePhone: PropTypes.string.isRequired,
  candidateAppliedDate: PropTypes.string.isRequired,
  candidateStatus: PropTypes.string.isRequired,
  statusOptions: PropTypes.arrayOf(
    PropTypes.shape({
      value: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      color: PropTypes.string.isRequired,
    })
  ).isRequired,
  currentStatusMeta: PropTypes.shape({
    value: PropTypes.string.isRequired,
    label: PropTypes.string.isRequired,
    color: PropTypes.string.isRequired,
  }).isRequired,
  rating: PropTypes.number,
  isBusy: PropTypes.bool.isRequired,
  isUpdatingStatus: PropTypes.bool.isRequired,
  isSavingRating: PropTypes.bool.isRequired,
  onStatusChange: PropTypes.func.isRequired,
  onRatingChange: PropTypes.func.isRequired,
  onOpenScheduleModal: PropTypes.func.isRequired,
  onOpenMessageModal: PropTypes.func.isRequired,
  onOpenRejectModal: PropTypes.func.isRequired,
};

export default CandidateHeader;

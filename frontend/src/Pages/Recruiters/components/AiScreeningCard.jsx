import PropTypes from 'prop-types';
import { FaCheckCircle, FaExclamationTriangle, FaRobot } from 'react-icons/fa';
import { formatMessageTime } from '../../../utils/format';

const RECOMMENDATION_LABELS = {
  strong_yes: 'Strong Yes',
  yes: 'Yes',
  maybe: 'Maybe',
  no: 'No',
};

const getAiTone = (score = 0) => {
  if (score >= 80) return { text: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', stroke: '#059669' };
  if (score >= 55) return { text: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', stroke: '#d97706' };
  return { text: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', stroke: '#dc2626' };
};

const AiScreeningCard = ({ canPreviewCv, aiScreening, aiAnalyzing, aiError, onAnalyze }) => {
  const visibleAiScore = aiScreening?.score ?? null;
  const aiTone = getAiTone(Number(visibleAiScore || 0));
  const aiCircumference = 2 * Math.PI * 44;
  const aiProgressOffset = aiCircumference - (Number(visibleAiScore || 0) / 100) * aiCircumference;

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <FaRobot className="text-indigo-600" />
            <h3 className="font-bold text-gray-800">AI Screening</h3>
          </div>
          <p className="mt-1 text-sm text-gray-500">
            Compare this CV against the job requirements and candidate profile.
          </p>
        </div>
        <button
          type="button"
          onClick={onAnalyze}
          disabled={!canPreviewCv || aiAnalyzing}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:bg-gray-300"
        >
          <FaRobot size={15} />
          {aiAnalyzing ? 'Analyzing...' : aiScreening ? 'Re-analyze' : 'Analyze with AI'}
        </button>
      </div>

      {!canPreviewCv && (
        <p className="mt-4 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Add a CV file before running AI screening.
        </p>
      )}

      {aiError && (
        <p className="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
          {aiError}
        </p>
      )}

      {aiAnalyzing && !aiScreening ? (
        <div className="mt-5 rounded-2xl border border-gray-100 bg-gray-50 p-6">
          <div className="h-4 w-40 animate-pulse rounded bg-gray-200" />
          <div className="mt-4 space-y-2">
            <div className="h-3 w-full animate-pulse rounded bg-gray-200" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-gray-200" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-gray-200" />
          </div>
        </div>
      ) : aiScreening ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-[180px_1fr]">
          <div className={`rounded-2xl border ${aiTone.border} ${aiTone.bg} p-5 text-center`}>
            <div className="relative mx-auto h-28 w-28">
              <svg className="-rotate-90" width="112" height="112" viewBox="0 0 112 112">
                <circle cx="56" cy="56" r="44" fill="none" stroke="#e5e7eb" strokeWidth="10" />
                <circle
                  cx="56"
                  cy="56"
                  r="44"
                  fill="none"
                  stroke={aiTone.stroke}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={aiCircumference}
                  strokeDashoffset={aiProgressOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-3xl font-extrabold ${aiTone.text}`}>{visibleAiScore}</span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">score</span>
              </div>
            </div>
            <div className={`mt-4 inline-flex rounded-full border px-3 py-1 text-xs font-bold ${aiTone.border} ${aiTone.text} bg-white`}>
              {RECOMMENDATION_LABELS[aiScreening.recommendation] || aiScreening.recommendation}
            </div>
            {aiScreening.screenedAt && (
              <p className="mt-3 text-xs text-gray-500">{formatMessageTime(aiScreening.screenedAt)}</p>
            )}
          </div>

          <div className="space-y-5">
            <div>
              <h4 className="text-sm font-bold text-gray-800">Summary</h4>
              <p className="mt-2 text-sm leading-6 text-gray-600">{aiScreening.summary}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-emerald-700">
                  <FaCheckCircle size={14} />
                  Strengths
                </h4>
                <ul className="space-y-2">
                  {(aiScreening.strengths || []).map((item, idx) => (
                    <li key={`${idx}-${item}`} className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-amber-700">
                  <FaExclamationTriangle size={14} />
                  Weaknesses
                </h4>
                <ul className="space-y-2">
                  {(aiScreening.weaknesses || []).map((item, idx) => (
                    <li key={`${idx}-${item}`} className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-gray-400">No AI screening result yet.</p>
      )}
    </div>
  );
};

AiScreeningCard.propTypes = {
  canPreviewCv: PropTypes.bool.isRequired,
  aiScreening: PropTypes.shape({
    score: PropTypes.number,
    recommendation: PropTypes.string,
    summary: PropTypes.string,
    strengths: PropTypes.arrayOf(PropTypes.string),
    weaknesses: PropTypes.arrayOf(PropTypes.string),
    screenedAt: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
  }),
  aiAnalyzing: PropTypes.bool.isRequired,
  aiError: PropTypes.string.isRequired,
  onAnalyze: PropTypes.func.isRequired,
};

export default AiScreeningCard;

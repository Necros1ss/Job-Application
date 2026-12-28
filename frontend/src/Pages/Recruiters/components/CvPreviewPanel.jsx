import PropTypes from 'prop-types';
import { FaEye } from 'react-icons/fa';

const CvPreviewPanel = ({
  cvFileName,
  coverLetter,
  canPreviewCv,
  isBusy,
  previewUrl,
  previewLoading,
  previewError,
  onPreviewCv,
  onDownloadCv,
}) => (
  <>
    <div className="bg-white rounded-2xl border border-gray-200 flex flex-col overflow-hidden min-h-[600px]">
      <div className="p-4 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
        <h3 className="font-semibold text-gray-700">CV: {cvFileName}</h3>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onDownloadCv}
            disabled={!canPreviewCv || isBusy}
            className="text-sm text-emerald-600 hover:underline font-medium disabled:text-gray-400 disabled:no-underline"
          >
            Download
          </button>
        </div>
      </div>
      <div className="flex-1 bg-gray-100 flex items-center justify-center m-4 rounded-xl border border-dashed border-gray-300 overflow-hidden">
        {previewUrl ? (
          <iframe title="CV Preview" src={previewUrl} className="w-full h-full bg-white" />
        ) : (
          <div className="text-center px-6">
            <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <FaEye size={24} className="text-gray-400" />
            </div>
            {previewError ? (
              <p className="text-sm text-red-500">{previewError}</p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onPreviewCv}
                  disabled={!canPreviewCv || previewLoading}
                  className="px-4 py-2 rounded-xl border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-sm font-medium disabled:text-gray-400 disabled:border-gray-200 disabled:hover:bg-transparent"
                >
                  {previewLoading ? 'Loading...' : 'Click to Preview CV'}
                </button>
                {!canPreviewCv && (
                  <p className="mt-3 text-sm text-gray-400">No CV file attached to this application.</p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>

    <div className="bg-white rounded-2xl border border-gray-200 p-5">
      <h3 className="font-bold text-gray-800 mb-3">Cover Letter</h3>
      {coverLetter ? (
        <p className="text-sm text-gray-600 leading-7 whitespace-pre-wrap">{coverLetter}</p>
      ) : (
        <p className="text-sm text-gray-400">No cover letter was included with this application.</p>
      )}
    </div>
  </>
);

CvPreviewPanel.propTypes = {
  cvFileName: PropTypes.string.isRequired,
  coverLetter: PropTypes.string,
  canPreviewCv: PropTypes.bool.isRequired,
  isBusy: PropTypes.bool.isRequired,
  previewUrl: PropTypes.string.isRequired,
  previewLoading: PropTypes.bool.isRequired,
  previewError: PropTypes.string.isRequired,
  onPreviewCv: PropTypes.func.isRequired,
  onDownloadCv: PropTypes.func.isRequired,
};

export default CvPreviewPanel;

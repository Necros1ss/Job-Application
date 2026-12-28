import PropTypes from 'prop-types';
import { formatMessageTime } from '../../../utils/format';

const NotesTimeline = ({ events, notes, newNote, isSavingNote, onNewNoteChange, onAddNote }) => (
  <>
    <div className="bg-white p-6 rounded-2xl border border-gray-200">
      <h3 className="font-bold text-gray-800 mb-4">Internal Notes</h3>
      <textarea
        rows="4"
        value={newNote}
        onChange={(event) => onNewNoteChange(event.target.value)}
        className="w-full border border-gray-200 rounded-xl px-4 py-3 focus:ring-2 focus:ring-emerald-200 focus:border-emerald-400 outline-none resize-none text-sm"
        placeholder="Add a private note about this candidate..."
      />
      <button
        type="button"
        onClick={onAddNote}
        disabled={isSavingNote || !newNote.trim()}
        className="mt-3 w-full px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium text-sm transition-colors disabled:bg-gray-300"
      >
        {isSavingNote ? 'Saving...' : 'Save Note'}
      </button>
      <div className="mt-4 space-y-3">
        {notes.map((note) => (
          <div key={note.id} className="rounded-xl bg-gray-50 border border-gray-100 p-3">
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{note.note}</p>
            <p className="text-xs text-gray-400 mt-2">{formatMessageTime(note.createdAt || note.created_at)}</p>
          </div>
        ))}
        {notes.length === 0 && (
          <p className="text-sm text-gray-400">No internal notes yet.</p>
        )}
      </div>
    </div>

    <div className="bg-white p-6 rounded-2xl border border-gray-200">
      <h3 className="font-bold text-gray-800 mb-4">Timeline</h3>
      {events.length === 0 ? (
        <p className="text-sm text-gray-500">No activity yet.</p>
      ) : (
        <div className="space-y-4">
          {events.map((event) => (
            <div key={event.id} className="flex gap-3">
              <div className="mt-1 w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-gray-800">{event.title}</p>
                {event.description && <p className="text-sm text-gray-500 mt-1">{event.description}</p>}
                <p className="text-xs text-gray-400 mt-1">{formatMessageTime(event.createdAt || event.created_at)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </>
);

NotesTimeline.propTypes = {
  events: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
      title: PropTypes.string,
      description: PropTypes.string,
      createdAt: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
      created_at: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
    })
  ).isRequired,
  notes: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
      note: PropTypes.string,
      createdAt: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
      created_at: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
    })
  ).isRequired,
  newNote: PropTypes.string.isRequired,
  isSavingNote: PropTypes.bool.isRequired,
  onNewNoteChange: PropTypes.func.isRequired,
  onAddNote: PropTypes.func.isRequired,
};

export default NotesTimeline;

import React, { useState, useEffect } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions } from '@mui/material';

function CreateDraftModal({ isOpen, onClose, assignment, userId, onDraftCreated }) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState(0);
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (assignment) {
      setTitle(assignment.name || '');
      setPriority(0);
      setFiles([]);
    }
  }, [assignment, isOpen]);

  const handleFileChange = (e) => {
    if (e.target.files?.length) {
      setFiles((prev) => [...prev, ...Array.from(e.target.files)]);
    }
  };

  const handleRemoveFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!assignment || !userId || submitting) return;

    setSubmitting(true);
    try {
      const createRes = await fetch('/api/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          canvasAssignmentId: String(assignment.id),
          canvasCourseId: String(assignment.course_id),
          title: title.trim() || assignment.name,
          userId,
          priority: Number(priority) || 0,
        }),
      });

      const createdData = await createRes.json();
      if (!createRes.ok) {
        throw new Error(createdData.error || 'Failed to create draft');
      }

      const newDraftId = createdData._id || createdData.draft?._id || createdData.data?._id;

      // 2. Upload all files in parallel
      if (files.length > 0) {
        await Promise.all(
          files.map((file) => {
            const formData = new FormData();
            formData.append('file', file);
            return fetch(`/api/draft/${newDraftId}/files?userId=${userId}`, {
              method: 'PUT',
              body: formData,
            });
          })
        );
      }

      onDraftCreated(assignment.id, newDraftId);
    } catch (error) {
      console.error('Error creating draft:', error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      slotProps={{
        paper: {
          sx: { borderRadius: 0 },
        },
      }}
    >
      <form onSubmit={handleSubmit} className="bg-slate-800 text-slate-100 border border-slate-700">
        <DialogTitle className="border-b border-slate-700 font-semibold">
          New Draft for {assignment?.name}
        </DialogTitle>

        <DialogContent className="flex flex-col gap-y-5 !pt-5">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Draft Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 text-slate-100 focus:outline-none focus:border-slate-400"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
                Priority
            </label>
            <input
                type="number"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 bg-slate-700 border border-slate-600 text-slate-100 focus:outline-none focus:border-slate-400"
                required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Attach Initial Files
            </label>
            <input
              type="file"
              multiple
              onChange={handleFileChange}
              className="block w-full text-sm text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:border-0 file:text-xs file:font-medium file:bg-slate-700 file:text-slate-200 hover:file:bg-slate-600 cursor-pointer"
            />

            {files.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-700 border border-slate-700 bg-slate-900/50">
                {files.map((file, idx) => (
                  <li key={idx} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span className="truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveFile(idx)}
                      className="text-slate-400 hover:text-red-400 text-xs ml-2"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>

        <DialogActions className="border-t border-slate-700 !px-6 !py-3 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-sm text-slate-300 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="tactile-button !w-auto !h-10 !px-5 text-sm font-medium !border-b-4"
          >
            {submitting ? 'Creating...' : 'Create & Open Draft'}
          </button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default CreateDraftModal;
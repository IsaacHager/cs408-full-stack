import React, { useState, useEffect } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions } from '@mui/material';

function CreateDraftModal({ isOpen, onClose, assignment, userId, onDraftCreated }) {
  const [title, setTitle] = useState('');
  const [todos, setTodos] = useState([]);
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskMinutes, setNewTaskMinutes] = useState('');
  const [newTaskCompleted, setNewTaskCompleted] = useState(false);
  const [activeParentId, setActiveParentId] = useState(null);
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (assignment) {
      setTitle(assignment.name || '');
      setTodos([]);
      setNewTaskText('');
      setNewTaskMinutes('');
      setNewTaskCompleted(false);
      setActiveParentId(null);
      setFiles([]);
    }
  }, [assignment, isOpen]);

  const handleAddTodo = () => {
    if (!newTaskText.trim()) return;

    const newTodo = {
      tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      parentId: activeParentId,
      task: newTaskText.trim(),
      timeMinutes: newTaskMinutes ? Number(newTaskMinutes) : 0,
      isCompleted: newTaskCompleted,
    };

    setTodos((prev) => [...prev, newTodo]);
    setNewTaskText('');
    setNewTaskMinutes('');
    setNewTaskCompleted(false);
    setActiveParentId(null);
  };

  const handleToggleTodo = (tempId, isCompleted) => {
    setTodos((prev) =>
      prev.map((t) => (t.tempId === tempId ? { ...t, isCompleted } : t))
    );
  };

  const handleRemoveTodo = (tempId) => {
    const getDescendantIds = (id) => {
      const children = todos.filter((t) => t.parentId === id);
      return [id, ...children.flatMap((c) => getDescendantIds(c.tempId))];
    };

    const idsToRemove = new Set(getDescendantIds(tempId));
    setTodos((prev) => prev.filter((t) => !idsToRemove.has(t.tempId)));

    if (idsToRemove.has(activeParentId)) {
      setActiveParentId(null);
    }
  };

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
      // 1. Create the base draft
      const createRes = await fetch('/api/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          canvasAssignmentId: String(assignment.id),
          canvasCourseId: String(assignment.course_id),
          title: title.trim() || assignment.name,
          userId,
        }),
      });

      const createdData = await createRes.json();
      if (!createRes.ok) {
        throw new Error(createdData.error || 'Failed to create draft');
      }

      const newDraftId = createdData._id || createdData.draft?._id || createdData.data?._id;

      // 2. Upload all files in parallel
      const filePromises = files.map((file) => {
        const formData = new FormData();
        formData.append('file', file);
        return fetch(`/api/draft/${newDraftId}/files?userId=${userId}`, {
          method: 'PUT',
          body: formData,
        });
      });

      // 3. Save tasks level-by-level in parallel so subtasks get their parent's Mongo _id
      const saveTodosByLevel = async () => {
        const tempToRealId = new Map();
        let currentLevel = todos.filter((t) => !t.parentId);

        while (currentLevel.length > 0) {
          const results = await Promise.all(
            currentLevel.map(async (item) => {
              const realParentId = item.parentId ? tempToRealId.get(item.parentId) : null;

              const res = await fetch(`/api/draft/${newDraftId}/todos?userId=${userId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  task: item.task,
                  timeMinutes: item.timeMinutes,
                  isCompleted: item.isCompleted,
                  parentId: realParentId,
                }),
              });

              const savedData = await res.json();
              if (!res.ok) throw new Error(savedData.error || 'Failed to create task');

              const createdTodo =
                savedData.todo ||
                savedData.data ||
                (Array.isArray(savedData.todos)
                  ? savedData.todos[savedData.todos.length - 1]
                  : savedData);

              return { tempId: item.tempId, realId: createdTodo?._id };
            })
          );

          const createdTempIds = new Set();
          results.forEach(({ tempId, realId }) => {
            if (realId) tempToRealId.set(tempId, realId);
            createdTempIds.add(tempId);
          });

          currentLevel = todos.filter((t) => t.parentId && createdTempIds.has(t.parentId));
        }
      };

      await Promise.all([Promise.all(filePromises), saveTodosByLevel()]);

      onDraftCreated(assignment.id, newDraftId);
    } catch (error) {
      console.error('Error creating draft with initial items:', error);
    } finally {
      setSubmitting(false);
    }
  };

  // Recursive helper to render nested tasks
  const renderTaskTree = (parentId = null, depth = 0) => {
    const branch = todos.filter((t) => t.parentId === parentId);
    if (branch.length === 0) return null;

    return branch.map((item) => (
      <React.Fragment key={item.tempId}>
        <li
          style={{ paddingLeft: `${12 + depth * 20}px` }}
          className="flex items-center justify-between pr-3 py-2 text-sm hover:bg-slate-800/60"
        >
          <div className="flex items-center gap-2 truncate">
            {depth > 0 && <span className="text-slate-500 text-xs">↳</span>}
            <input
              type="checkbox"
              checked={item.isCompleted}
              onChange={(e) => handleToggleTodo(item.tempId, e.target.checked)}
              className="h-3.5 w-3.5 border-slate-500 text-sky-500 cursor-pointer shrink-0"
            />
            <span className={`truncate ${item.isCompleted ? 'line-through text-slate-400' : ''}`}>
              {item.task}
            </span>
            {item.timeMinutes > 0 && (
              <span className="text-xs text-slate-400 shrink-0">({item.timeMinutes} mins)</span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0 ml-2">
            <button
              type="button"
              onClick={() => setActiveParentId(item.tempId)}
              className="text-xs text-sky-400 hover:text-sky-300"
            >
              + Subtask
            </button>
            <button
              type="button"
              onClick={() => handleRemoveTodo(item.tempId)}
              className="text-slate-400 hover:text-red-400 text-xs"
            >
              Remove
            </button>
          </div>
        </li>
        {renderTaskTree(item.tempId, depth + 1)}
      </React.Fragment>
    ));
  };

  const activeParentTask = todos.find((t) => t.tempId === activeParentId);

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{ sx: { borderRadius: 0 } }}
    >
      <form onSubmit={handleSubmit} className="bg-slate-800 text-slate-100 border border-slate-700">
        <DialogTitle className="border-b border-slate-700 font-semibold">
          New Draft for {assignment?.name}
        </DialogTitle>

        <DialogContent className="flex flex-col gap-y-5 !pt-5">
          {/* Draft Title */}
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

          {/* Initial Todos & Subtasks */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-slate-300">
                Initial Tasks
              </label>
              {activeParentTask && (
                <span className="text-xs text-sky-400 flex items-center gap-1.5">
                  Adding subtask to "{activeParentTask.task}"
                  <button
                    type="button"
                    onClick={() => setActiveParentId(null)}
                    className="text-slate-400 hover:text-white underline"
                  >
                    (cancel)
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 mb-2">
              <input
                type="checkbox"
                checked={newTaskCompleted}
                onChange={(e) => setNewTaskCompleted(e.target.checked)}
                title="Mark completed"
                className="h-4 w-4 border-slate-500 text-sky-500 cursor-pointer shrink-0"
              />
              <input
                type="text"
                placeholder={activeParentTask ? `Subtask for ${activeParentTask.task}...` : 'Add a task...'}
                value={newTaskText}
                onChange={(e) => setNewTaskText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTodo();
                  }
                }}
                className="flex-1 px-3 py-1.5 bg-slate-700 border border-slate-600 text-sm text-slate-100 focus:outline-none focus:border-slate-400"
              />
              <input
                type="number"
                placeholder="Mins"
                min="0"
                value={newTaskMinutes}
                onChange={(e) => setNewTaskMinutes(e.target.value)}
                className="w-20 px-2 py-1.5 bg-slate-700 border border-slate-600 text-sm text-slate-100 focus:outline-none focus:border-slate-400"
              />
              <button
                type="button"
                onClick={handleAddTodo}
                className="tactile-button !w-auto !h-9 !px-3 text-xs font-medium !border-b-4"
              >
                {activeParentTask ? 'Add Sub' : 'Add'}
              </button>
            </div>

            {todos.length > 0 && (
              <ul className="divide-y divide-slate-700 border border-slate-700 bg-slate-900/50">
                {renderTaskTree(null, 0)}
              </ul>
            )}
          </div>

          {/* Initial Files */}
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
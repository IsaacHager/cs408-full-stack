import { useState, useEffect } from 'react';
import { useUser } from '../context/UserContext';
import LoadingSpinner from '../components/LoadingSpinner';
import ToDoBar from '../components/ToDoBar';
import AutoPriorityModal from '../components/AutoPriorityModal';

function ToDoList() {
    const [selectedDraftId, setSelectedDraftId] = useState(null); const [priorityInput, setPriorityInput] = useState('');
    const { user } = useUser();
    const [drafts, setDrafts] = useState([]);
    const [loading, setLoading] = useState(false);
    const [collapsedDrafts, setCollapsedDrafts] = useState({});
    const [isAutoPrioritizing, setIsAutoPrioritizing] = useState(false);
    const [showAutoPriorityModal, setShowAutoPriorityModal] = useState(null);

    const selectedDraft = drafts.find((d) => d._id === selectedDraftId);

    const toggleDraftCollapse = (draftId) => {
        setCollapsedDrafts((prev) => ({
            ...prev,
            [draftId]: !prev[draftId],
        }));
    };

    useEffect(() => {
        setPriorityInput(selectedDraft?.priority ?? 0);
    }, [selectedDraft?._id, selectedDraft?.priority]);

    async function handleUpdateDraftPriority() {
        if (!selectedDraft || !user?.id) return;

        const parsedPriority = Number(priorityInput);
        if (Number.isNaN(parsedPriority) || parsedPriority === (selectedDraft.priority ?? 0)) {
            setPriorityInput(selectedDraft.priority ?? 0);
            return;
        }

        try {
            const response = await fetch(`/api/draft/${selectedDraft._id}`, {
                method: 'PUT',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priority: parsedPriority }),
            });

            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || 'Failed to update draft priority');
            }

            await fetchDrafts();
        } catch (error) {
            console.error('Error updating draft priority:', error);
            setPriorityInput(selectedDraft.priority ?? 0);
        }
    }

    async function handleAutoPrioritize({ strategy, prioritizeDrafts, pushCompletedToBottom, autoModalScope }) {
        if (!user?.id || !autoModalScope) return;

        const targetDrafts =
            autoModalScope === 'all'
                ? drafts
                : drafts.filter((d) => d._id === autoModalScope);

        const getRolledUpTime = (task, allTasks) => {
            const children = allTasks.filter(
                (t) => t.parentId && String(t.parentId) === String(task._id)
            );
            return children.reduce(
                (sum, child) => sum + getRolledUpTime(child, allTasks),
                Number(task.timeMinutes) || 0
            );
        };

        const compareTasks = (a, b, allTasks) => {
            if (pushCompletedToBottom && Boolean(a.isCompleted) !== Boolean(b.isCompleted)) {
                return a.isCompleted ? 1 : -1;
            }

            const timeA = getRolledUpTime(a, allTasks);
            const timeB = getRolledUpTime(b, allTasks);

            if (strategy === 'shortest-first') return timeA - timeB;
            if (strategy === 'longest-first') return timeB - timeA;

            const dueA = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
            const dueB = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
            if (dueA !== dueB) return dueA - dueB;

            return timeA - timeB;
        };

        try {
            setIsAutoPrioritizing(true);

            // 1. Optionally rank drafts when running globally
            if (autoModalScope === 'all' && prioritizeDrafts && drafts.length > 1) {
                const sortedDrafts = [...drafts].sort((a, b) => {
                    const dueA = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
                    const dueB = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
                    if (dueA !== dueB) return dueA - dueB;

                    const totalA = (a.todos || []).reduce((s, t) => s + (Number(t.timeMinutes) || 0), 0);
                    const totalB = (b.todos || []).reduce((s, t) => s + (Number(t.timeMinutes) || 0), 0);
                    return strategy === 'longest-first' ? totalB - totalA : totalA - totalB;
                });

                await Promise.all(
                    sortedDrafts.map((draft, idx) => {
                        // Highest priority number goes to index 0 (descending sort)
                        const newPriority = sortedDrafts.length - idx;
                        if (draft.priority === newPriority) return Promise.resolve();

                        return fetch(`/api/draft/${draft._id}`, {
                            method: 'PUT',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ priority: newPriority }),
                        });
                    })
                );
            }

            // 2. Rank tasks within each sibling group for every target draft
            for (const draft of targetDrafts) {
                const todos = draft.todos || [];
                const groups = todos.reduce((acc, task) => {
                    const key = task.parentId ? String(task.parentId) : 'root';
                    if (!acc[key]) acc[key] = [];
                    acc[key].push(task);
                    return acc;
                }, {});

                const taskUpdates = [];

                Object.values(groups).forEach((siblings) => {
                    const sorted = [...siblings].sort((a, b) => compareTasks(a, b, todos));
                    sorted.forEach((task, idx) => {
                        // Highest priority number goes to index 0 (descending sort)
                        const newPriority = sorted.length - idx;
                        if (task.priority !== newPriority) {
                            taskUpdates.push({ todoId: task._id, priority: newPriority });
                        }
                    });
                });

                await Promise.all(
                    taskUpdates.map(({ todoId, priority }) =>
                        fetch(`/api/draft/${draft._id}/todos/${todoId}`, {
                            method: 'PUT',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ priority }),
                        })
                    )
                );
            }

            await fetchDrafts();
            setShowAutoPriorityModal(null);
        } catch (error) {
            console.error('Error auto-prioritizing:', error);
        } finally {
            setIsAutoPrioritizing(false);
        }
    }

    async function fetchDrafts() {
        if (!user?.id) return;

        try {
            const response = await fetch('/api/draft', { credentials: 'include' });
            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Failed to load drafts');
            }

            setDrafts(data.data.sort((a, b) => b.priority - a.priority));
        } catch (error) {
            console.error('Error loading drafts:', error);
        }
    };

    useEffect(() => {
        fetchDrafts();
    }, [user?.id]);

    return (
        <div className="flex flex-row w-full h-full p-8 gap-6">
            <section className="flex-1 min-w-0 flex flex-col border-2 border-slate-700 p-4 gap-4 bg-slate-600 text-white">
                <header className="flex items-center justify-between border-b-2 border-slate-700 pb-2">
                    <div className="flex items-baseline gap-2 text-slate-100">
                        <h1 className="text-3xl font-bold underline">To Do</h1>
                        <span>{/* Total time */}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowAutoPriorityModal('all')}
                        className="tactile-button"
                    >
                        Auto
                    </button>
                </header>

                <ul className="flex flex-col gap-2">
                    {drafts.map((draft) => {
                        const isCollapsed = Boolean(collapsedDrafts[draft._id]);
                        const isSelected = selectedDraftId === draft._id;

                        return (
                            <li key={draft._id} className="flex flex-col">
                                <div className={`flex items-center justify-between px-3 py-2 text-sm font-bold ${isSelected ? 'bg-slate-700' : 'bg-slate-800 hover:bg-slate-800/80'} border-b-2 border-slate-900`}>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedDraftId(draft._id)}
                                        className="flex-1 text-left truncate hover:text-white"
                                    >
                                        {draft.title}
                                    </button>

                                    <button
                                        type="button"
                                        aria-label="Collapse or expand task"
                                        onClick={() => toggleDraftCollapse(draft._id)}
                                        className="text-slate-400 hover:text-white transition-transform shrink-0"
                                    >
                                        <svg
                                            className={`w-3.5 h-3.5 transition-transform duration-150 ${isCollapsed ? '-rotate-90' : 'rotate-0'}`}
                                            fill="none"
                                            stroke="currentColor"
                                            viewBox="0 0 24 24"
                                        >
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                strokeWidth="2"
                                                d="M19 9l-7 7-7-7"
                                            />
                                        </svg>
                                    </button>
                                </div>

                                {!isCollapsed && (
                                    <ToDoBar
                                        params={{
                                            draft,
                                            showHeader: false,
                                            onTaskChanged: fetchDrafts,
                                        }}
                                    />
                                )}
                            </li>
                        );
                    })}
                </ul>
            </section>

            <aside className="flex-1 min-w-0 flex flex-col gap-6">
                {selectedDraftId ? (
                    <section className="w-full min-w-0 flex flex-col border-2 border-slate-700 p-4 gap-4 bg-slate-600 text-white">
                        <header className="flex items-center justify-between border-b-2 border-slate-700 pb-2">
                            <h2 className="text-2xl font-bold underline">{selectedDraft?.title || 'Untitled Draft'}</h2>
                            <div className="flex items-center gap-2 shrink-0">
                                <label htmlFor="draft-priority" className="text-sm uppercase font-bold text-slate-200">
                                    Priority
                                </label>
                                <input
                                    id="draft-priority"
                                    type="number"
                                    value={priorityInput}
                                    onChange={(e) => setPriorityInput(e.target.value)}
                                    onBlur={handleUpdateDraftPriority}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.currentTarget.blur();
                                        }
                                    }}
                                    className="w-16 bg-slate-800 border border-slate-700 px-2 py-1 text-sm text-white text-center focus:outline-none focus:border-sky-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowAutoPriorityModal(selectedDraft._id)}
                                    className="tactile-button"
                                >
                                    Auto
                                </button>
                            </div>
                        </header>

                        <ToDoBar
                            params={{
                                draft: selectedDraft,
                                showHeader: true,
                                onTaskChanged: fetchDrafts,
                            }}
                        />
                    </section>
                ) : (
                    <div className="flex-1 flex items-center justify-center border-2 border-dashed border-slate-600 bg-slate-200/50 p-4 text-slate-600 font-medium">
                        Select a draft header to inspect its todo list
                    </div>
                )}
            </aside>
            <AutoPriorityModal
                isOpen={Boolean(showAutoPriorityModal)}
                onClose={() => setShowAutoPriorityModal(null)}
                onConfirm={handleAutoPrioritize}
                scope={showAutoPriorityModal}
                scopeTitle={
                    showAutoPriorityModal === 'all'
                        ? 'All Drafts'
                        : selectedDraft?.title || 'Selected Draft'
                }
                isSubmitting={isAutoPrioritizing}
            />
            {loading && (
                <LoadingSpinner />
            )}
        </div>
    );
}

export default ToDoList;
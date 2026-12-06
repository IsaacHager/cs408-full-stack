import { useState } from 'react';

function AutoPriorityModal({
    isOpen,
    onClose,
    onConfirm,
    scope = 'all',
    scopeTitle = 'All Drafts',
    isSubmitting = false,
}) {
    const [strategy, setStrategy] = useState('due-date-time');
    const [prioritizeDrafts, setPrioritizeDrafts] = useState(true);
    const [pushCompletedToBottom, setPushCompletedToBottom] = useState(true);

    if (!isOpen) return null;

    const handleSubmit = (e) => {
        e.preventDefault();
        onConfirm({
            strategy,
            prioritizeDrafts: scope === 'all' ? prioritizeDrafts : false,
            pushCompletedToBottom,
            autoModalScope: scope,
        });
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
            <div className="w-full max-w-md border-2 border-slate-700 bg-slate-800 p-5 text-slate-100 shadow-xl">
                <header className="border-b-2 border-slate-700 pb-3 mb-4">
                    <h2 className="text-xl font-bold">Auto-Assign Priorities</h2>
                    <p className="text-xs text-slate-400 mt-1">
                        Target: <span className="font-semibold text-slate-200">{scopeTitle}</span>
                    </p>
                </header>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <p className="text-sm text-slate-300 leading-relaxed">
                        This will automatically calculate and overwrite existing priorities for{' '}
                        <strong className="text-white">{scopeTitle}</strong>. Are you sure you want to continue?
                    </p>

                    <div className="flex flex-col gap-1.5">
                        <label
                            htmlFor="priority-strategy"
                            className="text-xs font-bold uppercase tracking-wider text-slate-400"
                        >
                            Prioritization Rule
                        </label>
                        <select
                            id="priority-strategy"
                            value={strategy}
                            onChange={(e) => setStrategy(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-600 px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
                        >
                            <option value="due-date-time">Urgency (Due Date, then Shortest First)</option>
                            <option value="shortest-first">Brevity (Shortest Time First)</option>
                            <option value="longest-first">Scale (Longest Time First)</option>
                        </select>
                    </div>

                    {scope === 'all' && (
                        <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={prioritizeDrafts}
                                onChange={(e) => setPrioritizeDrafts(e.target.checked)}
                                className="h-4 w-4 border-slate-500 text-sky-500 cursor-pointer"
                            />
                            <span>Reorder drafts</span>
                        </label>
                    )}

                    <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={pushCompletedToBottom}
                            onChange={(e) => setPushCompletedToBottom(e.target.checked)}
                            className="h-4 w-4 border-slate-500 text-sky-500 cursor-pointer"
                        />
                        <span>Move completed tasks to the bottom</span>
                    </label>

                    <div className="flex items-center justify-end gap-3 border-t-2 border-slate-700 pt-4 mt-2">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSubmitting}
                            className="px-3 py-1.5 text-sm font-medium text-slate-300 hover:text-white disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="tactile-button !w-auto px-4 py-1.5 text-sm font-bold disabled:opacity-50"
                        >
                            {isSubmitting ? 'Applying...' : 'Confirm & Prioritize'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default AutoPriorityModal;
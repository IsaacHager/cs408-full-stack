
function submissionConfirmModal({ isOpen, onClose, files }) {

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md bg-slate-800 border border-slate-700 p-6 shadow-2xl relative text-slate-100">
                <h2 className="text-xl font-bold tracking-tight">
                    Confirm Submission
                </h2>
                <div className="flex flex-col gap-2 my-4">
                    <span className="text-lg font-semibold">
                        Submitting files:
                    </span>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-lg border border-2 border-slate-600 bg-slate-600 text-white p-5">
                        {files.map((file, index) => (
                            <span key={index} className="inline-flex items-center bg-slate-500 p-2 gap-2">
                                {file.name}
                            </span>
                        ))}
                    </div>
                    <span className="text-sm text-rose-400 mt-2">
                        WARNING: This will actually submit the linked assignment on Canvas.
                    </span>
                </div>
                <div className="flex items-center justify-end gap-3 pt-2">
                    <button onClick={onClose} className="tactile-button !w-[75px]">
                        Cancel
                    </button>
                    <button onClick={onClose} className="tactile-button !w-[75px]">
                        Submit
                    </button>
                </div>
            </div>
        </div>
    )
}

export default submissionConfirmModal;
import { useState, useEffect } from 'react';

function SubmissionConfirmModal({
    isOpen,
    onClose,
    files = [],
    userId,
    courseId,
    assignmentId,
    onSubmitSuccess,
}) {
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (isOpen) {
            setError(null);
            setIsSubmitting(false);
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleConfirmSubmit = async () => {
        if (!userId || !courseId || !assignmentId) {
            setError('Missing user, course, or assignment information.');
            return;
        }

        if (files.length === 0) {
            setError('No files selected for submission.');
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            const formData = new FormData();
            formData.append('userId', userId);
            formData.append('courseId', courseId);
            formData.append('assignmentId', assignmentId);

            const resolvedFiles = await Promise.all(
                files.map(async (item) => {
                    if (item.source === 'upload' && item.file) {
                        return item.file;
                    }

                    if (!item.fileUrl) {
                        throw new Error(`Missing file source for ${item.name}`);
                    }

                    const fileRes = await fetch(item.fileUrl);
                    if (!fileRes.ok) {
                        throw new Error(`Failed to load draft file: ${item.name}`);
                    }

                    const blob = await fileRes.blob();
                    return new File([blob], item.name, {
                        type: blob.type || 'application/octet-stream',
                    });
                })
            );

            for (const file of resolvedFiles) {
                formData.append('files', file);
            }

            const response = await fetch('/api/canvas/submit', {
                method: 'POST',
                body: formData,
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Failed to submit assignment to Canvas.');
            }

            onSubmitSuccess?.(data.submission);
            onClose();
        } catch (err) {
            console.error('Submission error:', err);
            setError(err.message || 'An unexpected error occurred during submission.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
            onClick={() => !isSubmitting && onClose()}
        >
            <div
                className="w-full max-w-md bg-slate-800 border border-slate-700 p-6 shadow-2xl relative text-slate-100"
                onClick={(e) => e.stopPropagation()}
            >
                <h2 className="text-xl font-bold tracking-tight">
                    Confirm Submission
                </h2>
                <div className="flex flex-col gap-2 my-4">
                    <span className="text-lg font-semibold">
                        Submitting files:
                    </span>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-lg border-2 border-slate-600 bg-slate-600 text-white p-5">
                        {files.map((file, index) => (
                            <span key={file.fileId || index} className="inline-flex items-center bg-slate-500 p-2 gap-2">
                                {file.name}
                            </span>
                        ))}
                    </div>
                    <span className="text-sm text-rose-400 mt-2">
                        WARNING: This will actually submit the linked assignment on Canvas.
                    </span>
                    {error && (
                        <span className="text-sm text-rose-300 bg-rose-950/60 border border-rose-500 p-2 mt-1">
                            {error}
                        </span>
                    )}
                </div>
                <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                        onClick={onClose}
                        disabled={isSubmitting}
                        className="tactile-button !w-[75px] disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleConfirmSubmit}
                        disabled={isSubmitting || files.length === 0}
                        className="tactile-button !w-[95px] disabled:opacity-50"
                    >
                        {isSubmitting ? 'Sending...' : 'Submit'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default SubmissionConfirmModal;
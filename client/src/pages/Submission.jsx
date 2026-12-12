import { useState, useEffect, useRef } from 'react';
import { useUser } from "../context/UserContext";
import FilePreview from "../components/FilePreview";
import SubmissionConfirmModal from "../components/SubmissionConfirmModal";
import XButton from '../components/XButton';

function Submission() {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [submissionFiles, setSubmissionFiles] = useState([]);
    const [allDrafts, setAllDrafts] = useState([]);
    const [selectedDraftId, setSelectedDraftId] = useState(null);
    const [selectedDraft, setSelectedDraft] = useState(null);
    const [draftIdAssignmentStringMap, setDraftIdAssignmentStringMap] = useState({});
    const [assignment, setAssignment] = useState(null);
    const [filePreviewParams, setFilePreviewParams] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef(null);
    const { user } = useUser();

    useEffect(() => {
        if (!user?.id) return;
        let cancelled = false;

        const fetchDrafts = async () => {
            try {
                const response = await fetch('/api/draft', { credentials: 'include' });
                const data = await response.json();
                const list = Array.isArray(data) ? data : data.data || [];
                if (cancelled) return;

                setAllDrafts(list);
                setSelectedDraftId((prev) => prev ?? (list[0]?._id ? String(list[0]._id) : null));

                const entries = await Promise.all(
                    list.map(async (draft) => {
                        const res = await fetch(`/api/canvas/assignments/${draft.canvasCourseId}/${draft.canvasAssignmentId}`,
                            {
                                credentials: 'include'
                            });
                        const assignmentData = await res.json();
                        const label = assignmentData?.name
                            ? `- ${assignmentData.name} (${assignmentData.course_code})`
                            : '- Unnamed Assignment';

                        return [String(draft._id), label];
                    })
                );

                if (!cancelled) {
                    setDraftIdAssignmentStringMap(Object.fromEntries(entries));
                }
            } catch (error) {
                if (!cancelled) {
                    console.error('Error loading drafts:', error);
                }
            }
        };

        fetchDrafts();
        return () => {
            cancelled = true;
        };
    }, [user?.id]);

    useEffect(() => {
        if (!user?.id || !selectedDraftId || allDrafts.length === 0) return;
        let cancelled = false;

        const draft = allDrafts.find((d) => String(d._id) === String(selectedDraftId)) || null;
        setSelectedDraft(draft);

        if (!draft) return;

        const fetchAssignment = async () => {
            try {
                const assignmentResponse = await fetch(`/api/canvas/assignments/${draft.canvasCourseId}/${draft.canvasAssignmentId}`,
                    {
                        credentials: 'include'
                    });
                const assignmentData = await assignmentResponse.json();

                if (!assignmentResponse.ok) {
                    throw new Error(assignmentData.error || 'Failed to fetch assignment');
                }

                if (!cancelled) {
                    setAssignment(assignmentData);
                }
            } catch (error) {
                if (!cancelled) {
                    console.error('Error loading assignment:', error);
                }
            }
        };

        fetchAssignment();
        return () => {
            cancelled = true;
        };
    }, [user?.id, selectedDraftId, allDrafts]);

    const handleDraftChange = (newDraftId) => {
        setSelectedDraftId(newDraftId);
        setFilePreviewParams(null);
        setSubmissionFiles([]);
    };

    const handleAddToSubmission = () => {
        if (!filePreviewParams) return;

        setSubmissionFiles((prev) => {
            const alreadyAdded = prev.some((f) => f.fileId === filePreviewParams.fileId);
            if (alreadyAdded) return prev;
            return [
                ...prev,
                {
                    fileId: filePreviewParams.fileId,
                    name: filePreviewParams.fileName,
                    fileUrl: filePreviewParams.fileUrl,
                    source: 'draft',
                },
            ];
        });
    };

    const handleAddUploadedFiles = (fileList) => {
        const filesArray = Array.from(fileList || []);
        if (filesArray.length === 0) return;

        setSubmissionFiles((prev) => {
            const existingNames = new Set(prev.map((f) => f.name));
            const newEntries = filesArray
                .filter((file) => !existingNames.has(file.name))
                .map((file) => ({
                    fileId: `upload-${file.name}-${file.lastModified}`,
                    name: file.name,
                    file,
                    source: 'upload',
                }));
            return [...prev, ...newEntries];
        });
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isDragging) setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setIsDragging(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);

        if (e.dataTransfer?.files?.length) {
            handleAddUploadedFiles(e.dataTransfer.files);
        }
    };

    const handleRemoveFromSubmission = (fileId) => {
        setSubmissionFiles((prev) => prev.filter((f) => f.fileId !== fileId));
    };

    let fileUploading = false;

    return (
        <div className="flex flex-col w-full h-full gap-4 p-4">
            <div className="flex flex-row justify-between w-full items-center">
                <h1 className="text-left text-6xl font-semibold underline">
                    Submit {selectedDraft ? selectedDraft?.title : 'Draft'}
                </h1>
                <div className="border-2 border-black bg-slate-200 p-2 text-2xl">
                    <select
                        value={selectedDraftId || ''}
                        onChange={(e) => handleDraftChange(e.target.value)}
                        className="truncate"
                    >
                        {allDrafts.map((d) => (
                            <option key={d._id} value={String(d._id)} className="mr-2 truncate max-w-full">
                                {d.title || d.name || 'Untitled Draft'} {draftIdAssignmentStringMap[String(d._id)]}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="w-full">
                <div className="flex flex-row justify-between items-end mb-2">
                    <span className="text-lg font-semibold">
                        Draft Files:
                    </span>
                    <button
                        className="tactile-button p-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Add to Submission"
                        disabled={!filePreviewParams}
                        onClick={handleAddToSubmission}
                    >
                        <img src="/arrow-down-to-bracket-solid-full.svg" alt="Upload" className="invert object-contain" />
                    </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-lg border-2 border-slate-600 bg-slate-600 text-white p-5">
                    {!selectedDraft?.files || selectedDraft.files.length === 0 ? (
                        <span className="text-zinc-300 italic text-base">
                            None
                        </span>
                    ) : (
                        selectedDraft.files.map((item, index) => {
                            const isSelected = filePreviewParams?.fileId === item.fileId;
                            return (
                                <button
                                    key={item.fileId || index}
                                    onClick={() => {
                                        isSelected ?
                                            setFilePreviewParams(null) :
                                            setFilePreviewParams({
                                                fileId: item.fileId,
                                                fileUrl: `/api/draft/${selectedDraft._id}/files/${item.fileId}`,
                                                fileType: item.fileName.split('.').pop().toLowerCase(),
                                                fileName: item.fileName,
                                            });
                                    }}
                                    className={`inline-flex items-center px-3 py-1.5 transition-all gap-2 ${isSelected
                                        ? 'bg-slate-400 text-slate-900 font-semibold ring-2 ring-white'
                                        : 'bg-slate-700 hover:bg-slate-500 text-white'
                                        }`}
                                >
                                    {item.fileName}
                                </button>
                            );
                        })
                    )}

                    {fileUploading && <LoadingSpinner />}
                </div>
            </div>

            <div className="w-full self-stretch p-5 border-2 border-slate-600 bg-slate-600 text-white">
                {filePreviewParams ? (
                    <div>
                        <h3 className="text-xl font-bold mb-2">{filePreviewParams.fileName}</h3>
                        <FilePreview params={filePreviewParams} />
                    </div>
                ) : (
                    <span className="text-zinc-300 italic text-base">
                        No file selected for preview.
                    </span>
                )}
            </div>

            <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                    }
                }}
                className={`border-2 border-dashed h-full p-4 items-center justify-center flex flex-col gap-2 cursor-pointer transition-colors ${isDragging
                    ? 'border-slate-900 bg-slate-300/80'
                    : 'border-slate-600 bg-slate-200/50 hover:bg-slate-200/80'
                    }`}
            >
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                        handleAddUploadedFiles(e.target.files);
                        e.target.value = '';
                    }}
                />
                <div className="flex flex-col gap-2 items-center justify-center pointer-events-none">
                    <img src="/arrow-down-to-bracket-solid-full.svg" alt="Upload" className="w-12 h-12 object-contain filter" />
                    <span className="text-left text-lg font-medium">
                        {isDragging ? 'Drop files here' : 'Add Files'}
                    </span>
                    <span className="text-center text-base">
                        Drag and drop files here, or click to browse. Please ensure that you have reviewed your draft and attached all necessary files before submitting.
                    </span>
                </div>
                <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-wrap gap-2 bg-slate-200/50 border border-slate-600 p-2 min-w-[250px] justify-center cursor-default"
                >
                    {submissionFiles.length > 0 ? (
                        submissionFiles.map((file) => (
                            <span
                                key={file.fileId}
                                className="inline-flex items-center bg-slate-600 text-white px-3 py-1 gap-2"
                            >
                                {file.name}
                                <XButton onClick={() => handleRemoveFromSubmission(file.fileId)} />
                            </span>
                        ))
                    ) : (
                        <span className="text-zinc-800 italic text-base">
                            No files selected for submission.
                        </span>
                    )}
                </div>
            </div>

            <div className="flex flex-row justify-end w-full gap-4">
                <button
                    className="tactile-button !w-[200px] disabled:opacity-50"
                    disabled={submissionFiles.length === 0}
                    onClick={() => setIsModalOpen(true)}
                >
                    <img
                        src="/paper-plane-solid-full.svg"
                        alt="Submit"
                        className="w-5 h-5 mr-2 object-contain filter invert transition-all"
                    />
                    Submit
                </button>
            </div>

            <SubmissionConfirmModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                files={submissionFiles}
                userId={user?.id}
                courseId={selectedDraft?.canvasCourseId}
                assignmentId={selectedDraft?.canvasAssignmentId}
                onSubmitSuccess={() => {
                    setSubmissionFiles([]);
                    setFilePreviewParams(null);
                }}
            />
        </div>
    );
}

export default Submission;
import { useState } from 'react';
import FilePreview from "../components/FilePreview";
import SubmissionConfirmModal from "../components/SubmissionConfirmModal";

function Submission() {
    const [isModalOpen, setIsModalOpen] = useState(false);

    let draft;
    let assignment;
    let fileUploading = false;
    let filePreviewParams;

    return (
        <div className="flex flex-col w-full h-full gap-4 p-4">
            <div className="flex flex-row justify-between w-full items-center">
                <h1 className="text-left text-6xl font-semibold underline">
                    Submit {draft ? draft?.title : 'Draft'}
                </h1>
                <div className="border-2 border-black bg-slate-200 p-2">
                    <span className="text-left text-xl">
                        {assignment ? `${assignment?.name} - ${assignment?.course_code}` : 'No Assignment Selected'}
                    </span>
                </div>
            </div>
            <div className="w-full">
                <div className="flex flex-row justify-between items-end mb-2">
                    <span className="text-lg font-semibold">
                        Draft Files:
                    </span>
                    <button className="tactile-button p-2" alt="Add to Submission" onClick={() => { /* Handle add to submission */ }}>
                        <img src="/arrow-down-to-bracket-solid-full.svg" alt="Upload" className="invert object-contain" />
                    </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-lg border border-2 border-slate-600 bg-slate-600 text-white p-5">

                    {draft?.files.length === 0 || !draft?.files ? (
                        <span className="text-zinc-300 italic text-base">
                            None
                        </span>
                    ) : (
                        draft?.files.map((item, index) => (
                            <span key={item.fileId || index} className="inline-flex items-center hover:bg-slate-500 transition-all gap-2">
                                {item.fileName}
                            </span>
                        ))
                    )}

                    {fileUploading &&
                        <LoadingSpinner />
                    }
                </div>
            </div>
            <div className="w-full p-5 border border-2 border-slate-600 bg-slate-600 text-white">
                {filePreviewParams ? (
                    <FilePreview params={filePreviewParams} />
                ) : (
                    <span className="text-zinc-300 italic text-base">
                        No file selected for preview.
                    </span>
                )}
            </div>
            <div className="border-2 border-dashed border-slate-600 p-2 bg-slate-200/50 h-full p-4 items-center justify-center flex flex-col gap-2">
                <div className="flex flex-col gap-2 items-center justify-center">
                    <img src="/arrow-down-to-bracket-solid-full.svg" alt="Upload" className="w-12 h-12 object-contain filter" />
                    <span className="text-left text-lg">
                        Add Files
                    </span>
                    <span className="text-left text-base">
                        Please ensure that you have reviewed your draft and attached all necessary files before submitting.
                    </span>
                </div>
                <div className="bg-slate-200/50 border border-slate-600 p-2">
                    <span className="text-zinc-800 italic text-base">
                        No files selected for submission.
                    </span>
                </div>
            </div>
            <div className="flex flex-row justify-end w-full gap-4">
                <button
                    className="tactile-button !w-[200px]"
                    onClick={() => { setIsModalOpen(true); }}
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
                files={[{name: "A"}, {name: "Lot"}, {name: "Of"}, {name: "Files"}, {name: "To"}, {name: "Submit"}, {name: "ReallyLongFileNameSubmission"}]}
            />
        </div>
    );
}

export default Submission;
import React, { useRef, useState } from "react";
import { FileText, Upload, X } from "lucide-react";
import type { IngestJobStatus } from "../types";

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  chunkSize: number;
  overlap: number;
  onUploadFile: (
    file: File,
    onProgress?: (job: IngestJobStatus) => void
  ) => Promise<void>;
  onIngestText: (title: string, content: string) => Promise<void>;
}

export function UploadModal({
  isOpen,
  onClose,
  chunkSize,
  overlap,
  onUploadFile,
  onIngestText,
}: UploadModalProps) {
  const [mode, setMode] = useState<"file" | "text">("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [jobProgress, setJobProgress] = useState<IngestJobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const resetForm = () => {
    setSelectedFile(null);
    setTitle("");
    setContent("");
    setJobProgress(null);
    setError(null);
    setIsDragging(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleClose = () => {
    if (submitting) return;
    resetForm();
    onClose();
  };

  const handleSelectFile = (file: File | null) => {
    if (submitting) return;
    setSelectedFile(file);
    setJobProgress(null);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setJobProgress(null);
    setSubmitting(true);
    try {
      if (mode === "file") {
        if (!selectedFile) {
          throw new Error(
            "Please select or drop a .pdf, .txt, or .md file to index."
          );
        }
        await onUploadFile(selectedFile, (job) => {
          setJobProgress(job);
        });
      } else {
        if (!content.trim()) {
          throw new Error("Please paste document text before indexing.");
        }
        await onIngestText(title.trim() || "notes.txt", content);
      }
      resetForm();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to index document."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const progressPct =
    jobProgress && jobProgress.totalChunks > 0
      ? Math.round(
          (jobProgress.embeddedChunks / jobProgress.totalChunks) * 100
        )
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#0B1120] px-6 py-4 text-white">
          <h2
            id="upload-modal-title"
            className="text-base font-semibold tracking-tight text-white"
          >
            Ingest Document into Vector Store
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-40"
            aria-label="Close upload dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setMode("file");
                  setError(null);
                }}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === "file"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Upload File (.pdf, .txt, .md)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setMode("text");
                  setError(null);
                }}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === "text"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Paste Raw Text
              </button>
            </div>
            <div className="font-mono text-xs text-slate-500 tabular-nums">
              {chunkSize} chars · {overlap} overlap
            </div>
          </div>

          {mode === "file" ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md,.csv,.json,.log,text/plain,text/markdown,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  handleSelectFile(file);
                }}
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  if (submitting) return;
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (submitting) return;
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  if (dropped) {
                    handleSelectFile(dropped);
                  }
                }}
                className={`flex w-full flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-75 ${
                  isDragging
                    ? "border-blue-600 bg-blue-50/60"
                    : "border-slate-300 bg-slate-50/70 hover:border-blue-500 hover:bg-blue-50/30"
                }`}
              >
                {selectedFile ? (
                  <>
                    <FileText className="mb-2.5 h-7 w-7 text-blue-600" />
                    <span className="text-sm font-medium text-slate-900">
                      {selectedFile.name}
                    </span>
                    <span className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                      {selectedFile.size >= 1024 * 1024
                        ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`
                        : `${(selectedFile.size / 1024).toFixed(1)} KB`}{" "}
                      · Click or drop to change file
                    </span>
                  </>
                ) : (
                  <>
                    <Upload className="mb-2.5 h-7 w-7 text-slate-400" />
                    <span className="text-sm font-medium text-slate-800">
                      Click to choose or drag and drop a file
                    </span>
                    <span className="mt-1 text-xs text-slate-500">
                      Supports PDF, TXT, Markdown, CSV, JSON, and LOG (up to 25 MB)
                    </span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="doc-title"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Document Filename
                </label>
                <input
                  id="doc-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. api_sla_notes.txt"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="doc-content"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Document Content
                </label>
                <textarea
                  id="doc-content"
                  rows={7}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Paste technical documentation, policy clauses, or study notes here..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          )}

          {submitting && jobProgress && (
            <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">
                  {jobProgress.pages} pages · {jobProgress.totalChunks} chunks
                </span>
                <span className="font-mono text-slate-700 tabular-nums">
                  {jobProgress.embeddedChunks}/{jobProgress.totalChunks} (
                  {progressPct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full transition-all duration-300 ${
                    jobProgress.status === "rate_limit_wait"
                      ? "bg-amber-500"
                      : "bg-blue-600"
                  }`}
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
              <p className="text-xs text-slate-600">{jobProgress.message}</p>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="whitespace-nowrap rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="whitespace-nowrap rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting
                ? jobProgress
                  ? `Indexing (${progressPct}%)...`
                  : "Extracting & Chunking..."
                : "Index Document"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

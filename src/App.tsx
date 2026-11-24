import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Terminal,
  Trash2,
} from "lucide-react";
import { ChunkExplorer } from "./components/ChunkExplorer";
import { StepByStepGuide } from "./components/StepByStepGuide";
import { TelemetryLedger } from "./components/TelemetryLedger";
import { UploadModal } from "./components/UploadModal";
import type {
  ActiveTab,
  AppStatePayload,
  IngestJobStatus,
  RagQueryResult,
} from "./types";

const SAMPLE_QUESTIONS = [
  "How does DocuMind split PDF files and handle chunk boundaries?",
  "Why does ChromaDB require the same embedding model during ingestion and retrieval?",
  "How are cosine distance values converted into similarity scores?",
  "How does raising top-K affect prompt token costs?",
];

const GENERAL_DOC_QUESTIONS = [
  "Summarize the main topics and key definitions covered in the indexed documents.",
  "What are the core algorithms, structures, or rules explained in these notes?",
  "Give concrete examples or edge cases mentioned in the uploaded material.",
  "Compare the main approaches or trade-offs described across the pages.",
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("workbench");
  const [state, setState] = useState<AppStatePayload>({
    documents: [],
    chunks: [],
    telemetry: [],
    pythonFiles: [],
  });
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [chunkSize, setChunkSize] = useState(700);
  const [overlap, setOverlap] = useState(120);
  const [topK, setTopK] = useState(4);

  const [question, setQuestion] = useState("");
  const [querying, setQuerying] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<RagQueryResult | null>(null);
  const [expandedChunkId, setExpandedChunkId] = useState<string | null>(null);
  const [copiedCli, setCopiedCli] = useState(false);
  const [copiedAnswer, setCopiedAnswer] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);

  const parseApiJson = async (res: Response) => {
    const raw = await res.text();
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error(raw || `Request failed with status ${res.status}`);
    }
  };

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch("/api/state");
      const data = await parseApiJson(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to load DocuMind state.");
      }
      setState(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to connect to server."
      );
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const handleLoadSamples = async () => {
    setLoadingSamples(true);
    setQueryError(null);
    try {
      const res = await fetch("/api/documents/load-samples", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chunkSize, overlap }),
      });
      const data = await parseApiJson(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to index sample documents.");
      }
      await fetchState();
    } catch (err) {
      setQueryError(
        err instanceof Error ? err.message : "Failed to load sample corpus."
      );
    } finally {
      setLoadingSamples(false);
    }
  };

  const handleUploadFile = async (
    file: File,
    onProgress?: (job: IngestJobStatus) => void
  ) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("chunkSize", String(chunkSize));
    formData.append("overlap", String(overlap));

    const res = await fetch("/api/documents/upload?async=1", {
      method: "POST",
      body: formData,
    });
    const data = await parseApiJson(res);
    if (!res.ok) {
      throw new Error(data.error || "Failed to upload and index file.");
    }

    const initialJob = data.job as IngestJobStatus | undefined;
    if (!initialJob) {
      await fetchState();
      return;
    }

    onProgress?.(initialJob);
    let current = initialJob;
    while (current.status !== "completed" && current.status !== "failed") {
      await new Promise((resolve) => setTimeout(resolve, 750));
      const pollRes = await fetch(`/api/jobs/${current.id}`);
      const pollData = await parseApiJson(pollRes);
      if (!pollRes.ok) {
        throw new Error(
          pollData.error || "Lost connection while indexing document."
        );
      }
      current = pollData.job as IngestJobStatus;
      onProgress?.(current);
    }

    if (current.status === "failed") {
      throw new Error(current.error || "Failed to embed uploaded file.");
    }

    await fetchState();
  };

  const handleIngestText = async (title: string, content: string) => {
    const res = await fetch("/api/documents/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, content, chunkSize, overlap }),
    });
    const data = await parseApiJson(res);
    if (!res.ok) {
      throw new Error(data.error || "Failed to index pasted text.");
    }
    await fetchState();
  };

  const handleDeleteDocument = async (docId: string) => {
    const res = await fetch(`/api/documents/${docId}`, { method: "DELETE" });
    if (res.ok) {
      await fetchState();
    }
  };

  const handleClearTelemetry = async () => {
    const res = await fetch("/api/telemetry", { method: "DELETE" });
    if (res.ok) {
      await fetchState();
    }
  };

  const handleAsk = async (submittedQuestion?: string) => {
    const q = (submittedQuestion ?? question).trim();
    if (!q) return;
    if (submittedQuestion) setQuestion(submittedQuestion);

    setQuerying(true);
    setQueryError(null);
    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, topK }),
      });
      const data = await parseApiJson(res);
      if (!res.ok) {
        throw new Error(data.error || "RAG query failed.");
      }
      setLatestResult(data as RagQueryResult);
      setExpandedChunkId(data.retrievedChunks?.[0]?.id ?? null);
      await fetchState();
    } catch (err) {
      setQueryError(
        err instanceof Error ? err.message : "Failed to process query."
      );
    } finally {
      setQuerying(false);
    }
  };

  const cliCommandSnippet = `python documind.py ingest doc.pdf --chunk-size ${chunkSize} --overlap ${overlap}\npython documind.py ask "..." --top-k ${topK}`;

  const handleCopyCli = async () => {
    await navigator.clipboard.writeText(cliCommandSnippet);
    setCopiedCli(true);
    setTimeout(() => setCopiedCli(false), 1800);
  };

  const handleCopyAnswer = async () => {
    if (!latestResult?.answer) return;
    await navigator.clipboard.writeText(latestResult.answer);
    setCopiedAnswer(true);
    setTimeout(() => setCopiedAnswer(false), 1800);
  };

  const suggestedPrompts = useMemo(() => {
    if (state.documents.length === 0) return SAMPLE_QUESTIONS;
    const onlySamples = state.documents.every((d) =>
      d.name.startsWith("documind_")
    );
    return onlySamples ? SAMPLE_QUESTIONS : GENERAL_DOC_QUESTIONS;
  }, [state.documents]);

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: "workbench", label: "Workbench" },
    { id: "chunks", label: "Vector Index" },
    { id: "guide", label: "Build Guide" },
    { id: "telemetry", label: "Telemetry" },
  ];

  const totalCostUsd = state.telemetry.reduce(
    (sum, item) => sum + item.estimatedCostUsd,
    0
  );

  const renderAnswerWithCitations = (text: string) => {
    const parts = text.split(/(\[Source\s+\d+\])/g);
    return parts.map((part, idx) => {
      const match = part.match(/^\[Source\s+(\d+)\]$/);
      if (!match || !latestResult) {
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      }
      const refNum = Number(match[1]);
      const targetChunk = latestResult.retrievedChunks.find(
        (c) => c.ref === refNum
      );
      if (!targetChunk) {
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      }
      return (
        <button
          key={idx}
          type="button"
          onClick={() => {
            setExpandedChunkId(targetChunk.id);
            document
              .getElementById(`chunk-card-${targetChunk.id}`)
              ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }}
          className="mx-0.5 inline-flex items-center rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
          title={`Jump to ${targetChunk.source}, page ${targetChunk.page}`}
        >
          {part}
        </button>
      );
    });
  };

  return (
    <div className="min-h-screen bg-[#F1F4F8] text-slate-900">
      <header className="border-b border-slate-800 bg-[#0B1120] text-white">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-8 px-6">
          <button
            type="button"
            onClick={() => setActiveTab("workbench")}
            className="whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-white focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            DocuMind
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 md:flex"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`whitespace-nowrap shrink-0 border-b-2 py-4 text-sm font-medium transition-colors ${
                    active
                      ? "border-blue-500 text-white"
                      : "border-transparent text-slate-400 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-blue-400"
            >
              Upload Document
            </button>
          </div>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-5 overflow-x-auto border-t border-slate-800/80 px-6 py-2.5 md:hidden"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 text-xs font-medium ${
                  active ? "text-blue-400" : "text-slate-400"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-[1400px] px-6 py-8">
        {loadError && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {loadError}
          </div>
        )}

        {activeTab === "workbench" && (
          <div className="space-y-7">
            <section className="bg-grid-architectural overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex flex-col justify-between gap-6 p-6 lg:flex-row lg:items-center">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                    Document Q&amp;A using RAG
                  </h1>
                  <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
                    Ingest text or PDF files, inspect overlapping vector windows,
                    retrieve nearest passages by cosine similarity, and track
                    latency, token usage, and USD cost per request.
                  </p>
                </div>

                <div className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="px-4 py-3">
                    <div className="text-[11px] text-slate-500">Documents</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      {state.documents.length}
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <div className="text-[11px] text-slate-500">
                      Vector Chunks
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-blue-600 tabular-nums">
                      {state.chunks.length.toLocaleString()}
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <div className="text-[11px] text-slate-500">Queries</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      {state.telemetry.length}
                    </div>
                  </div>
                  <div className="bg-[#0B1120] px-4 py-3 text-white">
                    <div className="text-[11px] text-slate-400">
                      Session Cost
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-white tabular-nums">
                      ${totalCostUsd.toFixed(5)}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
              <aside className="space-y-6 lg:col-span-4">
                <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Indexed Corpus
                    </h2>
                    <button
                      type="button"
                      onClick={handleLoadSamples}
                      disabled={loadingSamples}
                      className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
                    >
                      {loadingSamples ? "Indexing..." : "Load Sample Docs"}
                    </button>
                  </div>

                  {initialLoading ? (
                    <div className="space-y-3 p-5">
                      <div className="h-11 animate-pulse rounded-lg bg-slate-100" />
                      <div className="h-11 animate-pulse rounded-lg bg-slate-100" />
                    </div>
                  ) : state.documents.length === 0 ? (
                    <div className="p-5">
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            No documents indexed yet
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-500">
                            Upload a .pdf, .txt, or .md file, or load the
                            sample architecture docs to populate the vector
                            store.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-200">
                      {state.documents.map((doc) => (
                        <li
                          key={doc.id}
                          className="flex items-start justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50/70"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-[10px] font-semibold text-white">
                              {doc.fileType.toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-mono text-xs font-semibold text-slate-900">
                                {doc.name}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                                <span>{doc.pages} pg</span>
                                <span aria-hidden="true">·</span>
                                <span>{doc.chunkCount} chunks</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {doc.ingestMs >= 1000
                                    ? `${(doc.ingestMs / 1000).toFixed(1)}s`
                                    : `${doc.ingestMs.toFixed(0)}ms`}
                                </span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteDocument(doc.id)}
                            className="shrink-0 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remove ${doc.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Pipeline Parameters
                    </h2>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      cosine · top-{topK}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    Chunk settings apply to new uploads; Top-K sets how many
                    passages enter each prompt.
                  </p>

                  <div className="mt-5 space-y-4">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="range-chunk-size"
                          className="font-medium text-slate-700"
                        >
                          Chunk Size
                        </label>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {chunkSize} chars
                        </span>
                      </div>
                      <input
                        id="range-chunk-size"
                        type="range"
                        min={300}
                        max={2000}
                        step={50}
                        value={chunkSize}
                        onChange={(e) => setChunkSize(Number(e.target.value))}
                        className="documind-range mt-2 w-full"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="range-overlap"
                          className="font-medium text-slate-700"
                        >
                          Chunk Overlap
                        </label>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {overlap} chars
                        </span>
                      </div>
                      <input
                        id="range-overlap"
                        type="range"
                        min={0}
                        max={300}
                        step={20}
                        value={overlap}
                        onChange={(e) => setOverlap(Number(e.target.value))}
                        className="documind-range mt-2 w-full"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="range-topk"
                          className="font-medium text-slate-700"
                        >
                          Retrieved Top-K Chunks
                        </label>
                        <span className="font-mono font-semibold text-blue-600 tabular-nums">
                          k = {topK}
                        </span>
                      </div>
                      <input
                        id="range-topk"
                        type="range"
                        min={1}
                        max={8}
                        step={1}
                        value={topK}
                        onChange={(e) => setTopK(Number(e.target.value))}
                        className="documind-range mt-2 w-full"
                      />
                    </div>
                  </div>

                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <Terminal className="h-3.5 w-3.5 text-slate-500" />
                        Python CLI Equivalent
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleCopyCli}
                          className="text-xs font-medium text-slate-500 transition-colors hover:text-slate-900"
                        >
                          {copiedCli ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("guide")}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          Full Codebase
                        </button>
                      </div>
                    </div>
                    <pre className="dark-scroll mt-2 overflow-x-auto rounded-lg bg-[#0B1120] p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                      <code>{cliCommandSnippet}</code>
                    </pre>
                  </div>
                </section>
              </aside>

              <div className="space-y-6 lg:col-span-8">
                <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAsk();
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="rag-question"
                        className="block text-sm font-semibold text-slate-900"
                      >
                        Ask a Question Against Indexed Documents
                      </label>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {state.chunks.length > 0
                          ? `${state.chunks.length.toLocaleString()} vectors ready`
                          : "Index empty"}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-col gap-3 rounded-lg border border-slate-300/90 bg-slate-50/50 p-1.5 transition-all focus-within:border-blue-600 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-600/10 sm:flex-row">
                      <input
                        id="rag-question"
                        type="text"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder={
                          state.chunks.length === 0
                            ? "Load sample documents or upload a PDF/TXT file first..."
                            : "Ask a specific question grounded in your indexed documents..."
                        }
                        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={querying || !question.trim()}
                        className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-blue-600 px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {querying ? "Retrieving & Answering..." : "Run RAG Query"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </form>

                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <div className="mb-2 text-xs font-medium text-slate-500">
                      Suggested prompts
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {suggestedPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => handleAsk(prompt)}
                          disabled={querying || state.chunks.length === 0}
                          className="group flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-left text-xs text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span className="leading-snug">{prompt}</span>
                          <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-600" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {queryError && (
                    <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                      {queryError}
                    </div>
                  )}
                </section>

                {querying && (
                  <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                    <div className="space-y-3">
                      <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
                      <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
                      <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
                      <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
                    </div>
                  </section>
                )}

                {!querying && latestResult && (
                  <div className="space-y-6">
                    <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      <div className="border-b border-slate-200 p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="text-sm font-semibold text-slate-900">
                            Grounded Answer
                          </h2>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-xs text-slate-500 tabular-nums">
                              {latestResult.telemetry.model} · Top similarity{" "}
                              <strong className="text-emerald-700">
                                {latestResult.telemetry.topSimilarity.toFixed(4)}
                              </strong>
                            </span>
                            <button
                              type="button"
                              onClick={handleCopyAnswer}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            >
                              {copiedAnswer ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copy
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="mt-4 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                          {renderAnswerWithCitations(latestResult.answer)}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 divide-y divide-slate-200 bg-slate-50/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                        <div className="px-5 py-3.5">
                          <div className="text-[11px] text-slate-500">
                            Total Response Time
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {latestResult.telemetry.totalMs.toFixed(1)} ms
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                            {latestResult.telemetry.retrievalMs.toFixed(1)} ms
                            search · {latestResult.telemetry.llmMs.toFixed(1)} ms
                            LLM
                          </div>
                        </div>
                        <div className="px-5 py-3.5">
                          <div className="text-[11px] text-slate-500">
                            Prompt Tokens
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {latestResult.telemetry.promptTokens.toLocaleString()}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                            Top-{latestResult.telemetry.topK} context + query
                          </div>
                        </div>
                        <div className="px-5 py-3.5">
                          <div className="text-[11px] text-slate-500">
                            Completion Tokens
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {latestResult.telemetry.completionTokens.toLocaleString()}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                            Total{" "}
                            {latestResult.telemetry.totalTokens.toLocaleString()}
                          </div>
                        </div>
                        <div className="bg-[#0B1120] px-5 py-3.5 text-white">
                          <div className="text-[11px] text-slate-400">
                            Approximate Cost
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-semibold text-white tabular-nums">
                            ${latestResult.telemetry.estimatedCostUsd.toFixed(6)}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-blue-400 tabular-nums">
                            Logged to telemetry
                          </div>
                        </div>
                      </div>
                    </section>

                    <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-6 py-3.5">
                        <h2 className="text-sm font-semibold text-slate-900">
                          Retrieved Context Chunks (
                          {latestResult.retrievedChunks.length})
                        </h2>
                        <span className="text-xs text-slate-500">
                          Ranked by cosine similarity
                        </span>
                      </div>

                      <div className="divide-y divide-slate-200">
                        {latestResult.retrievedChunks.map((chunk) => {
                          const isExpanded = expandedChunkId === chunk.id;
                          const simPct = Math.max(
                            6,
                            Math.min(100, Math.round(chunk.similarity * 100))
                          );
                          return (
                            <div
                              key={chunk.id}
                              id={`chunk-card-${chunk.id}`}
                              className={`px-6 py-4 transition-colors ${
                                isExpanded ? "bg-blue-50/25" : "hover:bg-slate-50/60"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedChunkId(isExpanded ? null : chunk.id)
                                }
                                className="flex w-full items-center justify-between gap-4 text-left"
                              >
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-mono font-semibold text-blue-600 tabular-nums">
                                    [Source {chunk.ref}]
                                  </span>
                                  <span className="font-mono font-semibold text-slate-900">
                                    {chunk.source}
                                  </span>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="text-slate-500 tabular-nums">
                                    Page {chunk.page}
                                  </span>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="text-slate-500 tabular-nums">
                                    Chunk #{chunk.chunkIndex}
                                  </span>
                                </div>

                                <div className="flex shrink-0 items-center gap-3">
                                  <div className="hidden items-center gap-2 sm:flex">
                                    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                                      <div
                                        className="h-full rounded-full bg-blue-600"
                                        style={{ width: `${simPct}%` }}
                                      />
                                    </div>
                                    <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                                      {chunk.similarity.toFixed(4)}
                                    </span>
                                  </div>
                                  <span className="font-mono text-xs font-medium text-slate-700 tabular-nums sm:hidden">
                                    {chunk.similarity.toFixed(4)}
                                  </span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-4 w-4 text-slate-400" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4 text-slate-400" />
                                  )}
                                </div>
                              </button>

                              {isExpanded ? (
                                <p className="mt-3 text-sm leading-relaxed text-slate-700">
                                  {chunk.text}
                                </p>
                              ) : (
                                <p className="mt-1.5 truncate text-xs text-slate-500">
                                  {chunk.text}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  </div>
                )}

                {!querying && !latestResult && (
                  <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                    <h2 className="text-base font-semibold text-slate-900">
                      How the DocuMind RAG Pipeline Works
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {state.chunks.length === 0
                        ? "Upload a PDF/TXT document or load the sample corpus on the left, then submit any question above."
                        : "Your vector index is ready. Submit a question above or select one of the suggested prompts to trace vector retrieval, citations, latency, and token cost."}
                    </p>

                    <div className="mt-6 grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      <div className="p-5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 font-mono text-[11px] font-semibold text-white">
                            01
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            Ingest &amp; Chunk
                          </span>
                        </div>
                        <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                          Files are parsed page by page and segmented into{" "}
                          <span className="font-mono font-semibold text-slate-900">
                            {chunkSize}
                          </span>
                          -character windows with{" "}
                          <span className="font-mono font-semibold text-slate-900">
                            {overlap}
                          </span>{" "}
                          chars overlap before computing dense embeddings.
                        </p>
                      </div>
                      <div className="p-5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 font-mono text-[11px] font-semibold text-white">
                            02
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            Vector Retrieval
                          </span>
                        </div>
                        <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                          Your query is embedded in the same vector space and
                          matched against every stored passage via cosine
                          similarity.
                        </p>
                      </div>
                      <div className="p-5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 font-mono text-[11px] font-semibold text-white">
                            03
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            Grounded Telemetry
                          </span>
                        </div>
                        <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                          Only the top-
                          <span className="font-mono font-semibold text-slate-900">
                            {topK}
                          </span>{" "}
                          passages enter the LLM prompt. Every answer records
                          latency, token counts, and USD cost.
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5">
                      {state.chunks.length === 0 && (
                        <button
                          type="button"
                          onClick={handleLoadSamples}
                          disabled={loadingSamples}
                          className="whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
                        >
                          {loadingSamples
                            ? "Indexing Sample Corpus..."
                            : "Load Sample Corpus"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveTab("guide")}
                        className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        Read Step-by-Step Python Build Guide
                      </button>
                    </div>
                  </section>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "chunks" && (
          <ChunkExplorer
            documents={state.documents}
            chunks={state.chunks}
            onOpenUpload={() => setUploadOpen(true)}
            onLoadSamples={handleLoadSamples}
            loadingSamples={loadingSamples}
          />
        )}

        {activeTab === "guide" && (
          <StepByStepGuide pythonFiles={state.pythonFiles} />
        )}

        {activeTab === "telemetry" && (
          <TelemetryLedger
            telemetry={state.telemetry}
            onClearTelemetry={handleClearTelemetry}
            onGoToWorkbench={() => setActiveTab("workbench")}
          />
        )}
      </main>

      <UploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        chunkSize={chunkSize}
        overlap={overlap}
        onUploadFile={handleUploadFile}
        onIngestText={handleIngestText}
      />
    </div>
  );
}

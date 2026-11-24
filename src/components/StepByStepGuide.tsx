import React, { useMemo, useState } from "react";
import { ArrowRight, Check, Copy, Download, Terminal } from "lucide-react";
import type { PythonCliFile } from "../types";

interface StepByStepGuideProps {
  pythonFiles: PythonCliFile[];
}

interface BuildStep {
  number: string;
  title: string;
  targetFile: string;
  command: string;
  summary: string;
  details: string[];
}

const BUILD_STEPS: BuildStep[] = [
  {
    number: "01",
    title: "Environment, Dependencies & Configuration",
    targetFile: "requirements.txt",
    command:
      "python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt",
    summary:
      "Install the four core Python building blocks: pypdf for PDF text extraction, sentence-transformers for local dense embeddings, chromadb for persistent HNSW vector storage, and the LLM SDK for grounded generation.",
    details: [
      "chromadb stores both text chunks and their vector embeddings on disk in ./chroma_db using cosine distance.",
      "sentence-transformers loads all-MiniLM-L6-v2 locally (384 dimensions) so document indexing costs zero embedding API fees.",
      "config.py centralizes chunk size (700 chars), overlap (120 chars), top-K retrieval count (4), and per-million token USD pricing.",
    ],
  },
  {
    number: "02",
    title: "Reading Text & PDF Files Page by Page",
    targetFile: "ingest.py",
    command:
      "python documind.py ingest ./my_document.pdf --chunk-size 700 --overlap 120",
    summary:
      "Read .txt and .md files directly as UTF-8, and parse .pdf documents page by page with pypdf.PdfReader so every extracted segment retains its exact source filename and page number.",
    details: [
      "Preserving page numbers during extraction lets the final LLM answer cite exact pages alongside filenames.",
      "Empty or image-only PDF pages are skipped cleanly while raising clear errors if a file contains no extractable text.",
    ],
  },
  {
    number: "03",
    title: "Overlapping Sentence-Aware Chunking",
    targetFile: "ingest.py",
    command: "python documind.py ingest ./architecture_spec.txt",
    summary:
      "Split long pages into 700-character windows with 120 characters of overlap, snapping split points to the nearest sentence ending (. ? !) in the final 20% of the window.",
    details: [
      "Single huge documents dilute embedding vectors; compact chunks let each vector represent one focused concept.",
      "Overlap ensures facts straddling a boundary appear intact in at least one chunk.",
    ],
  },
  {
    number: "04",
    title: "Embedding & Upserting into ChromaDB",
    targetFile: "config.py",
    command: "python documind.py stats",
    summary:
      "Encode all chunks into unit-normalized 384-dimensional vectors via SentenceTransformer(normalize_embeddings=True) and upsert them into ChromaDB with deterministic SHA-256 IDs.",
    details: [
      "Unit normalization makes cosine similarity equivalent to a fast dot product.",
      "Deterministic IDs prevent duplicate chunks if you re-run ingest on an updated or unchanged file.",
    ],
  },
  {
    number: "05",
    title: "Cosine Retrieval & Grounded LLM Prompting",
    targetFile: "query.py",
    command:
      'python documind.py ask "How does ChromaDB convert distance to similarity?" --top-k 4',
    summary:
      "Embed the user's question with the exact same Sentence-Transformer model, query ChromaDB for the top-K nearest chunks, and constrain the LLM via system_instruction to answer strictly from those excerpts.",
    details: [
      "ChromaDB returns cosine distance d; similarity is computed as 1.0 - d.",
      "Every retrieved chunk is formatted as [Source N: filename, p.X] so the model cites verifiable passages inline.",
    ],
  },
  {
    number: "06",
    title: "Recording Response Time, Tokens & Cost",
    targetFile: "telemetry.py",
    command: "python documind.py chat",
    summary:
      "Wrap retrieval and LLM calls with time.perf_counter(), read prompt_token_count and candidates_token_count from usage_metadata, compute approximate USD cost, and append JSON lines to logs/telemetry.jsonl.",
    details: [
      "Splitting retrieval_ms from llm_ms exposes whether bottlenecks live in local vector search or remote generation.",
      "Storing prompt vs. completion tokens reveals when top-K or chunk size is inflating input token spend.",
    ],
  },
];

const STACK_STAGES = [
  { step: "1. Parse", tech: "pypdf + UTF-8", detail: "Page-level text extraction" },
  { step: "2. Embed", tech: "Sentence-Transformers", detail: "384d unit vectors" },
  { step: "3. Index", tech: "ChromaDB (HNSW)", detail: "Persistent cosine store" },
  { step: "4. Answer", tech: "LLM API + JSONL", detail: "Grounded + cost logged" },
];

export function StepByStepGuide({ pythonFiles }: StepByStepGuideProps) {
  const [activeFileName, setActiveFileName] = useState<string>(
    pythonFiles[0]?.name ?? "documind.py"
  );
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const selectedFile = useMemo(
    () =>
      pythonFiles.find((f) => f.name === activeFileName) ??
      pythonFiles[0] ??
      null,
    [pythonFiles, activeFileName]
  );

  const codeLines = useMemo(
    () => (selectedFile ? selectedFile.content.split("\n") : []),
    [selectedFile]
  );

  const handleCopyCode = async (file: PythonCliFile) => {
    await navigator.clipboard.writeText(file.content);
    setCopiedFile(file.name);
    setTimeout(() => setCopiedFile(null), 1800);
  };

  const handleCopyCommand = async (cmd: string) => {
    await navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  const handleDownloadFile = (file: PythonCliFile) => {
    const blob = new Blob([file.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Step-by-Step Python CLI Architecture
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
          Every stage below corresponds directly to a runnable Python module in{" "}
          <span className="font-mono font-medium text-slate-900">
            python_cli/
          </span>
          . Select a step to inspect its code, copy terminal commands, or
          download files for local execution.
        </p>

        <div className="mt-5 grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {STACK_STAGES.map((stage, idx) => (
            <div key={stage.step} className="flex items-center justify-between px-4 py-3">
              <div>
                <div className="font-mono text-[11px] font-semibold text-blue-600">
                  {stage.step}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-slate-900">
                  {stage.tech}
                </div>
                <div className="text-[11px] text-slate-500">{stage.detail}</div>
              </div>
              {idx < STACK_STAGES.length - 1 && (
                <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-slate-300 sm:block" />
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          {BUILD_STEPS.map((step) => {
            const isSelected = selectedFile?.name === step.targetFile;
            return (
              <div
                key={step.number}
                className={`rounded-xl border bg-white p-5 transition-all ${
                  isSelected
                    ? "border-blue-600 ring-2 ring-blue-600/10"
                    : "border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs font-semibold text-blue-600 tabular-nums">
                      Step {step.number} · {step.targetFile}
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-slate-900">
                      {step.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveFileName(step.targetFile)}
                    className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      isSelected
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {isSelected ? "Viewing Code" : "View Code"}
                  </button>
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                  {step.summary}
                </p>

                <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-600">
                  {step.details.map((detail, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="font-mono text-blue-600">–</span>
                      <span>{detail}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-3.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-900 px-3 py-2 text-slate-200">
                  <div className="flex min-w-0 items-center gap-2">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                    <code className="truncate font-mono text-[11px]">
                      {step.command}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCommand(step.command)}
                    className="shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                    aria-label={`Copy command for step ${step.number}`}
                  >
                    {copiedCmd === step.command ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-7">
          <div className="sticky top-6 overflow-hidden rounded-xl border border-slate-800 bg-[#0B1120] shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A] px-4 py-3">
              <div className="flex flex-wrap items-center gap-1">
                {pythonFiles.map((file) => (
                  <button
                    key={file.name}
                    type="button"
                    onClick={() => setActiveFileName(file.name)}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 font-mono text-xs transition-colors ${
                      selectedFile?.name === file.name
                        ? "bg-blue-600 font-medium text-white"
                        : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                    }`}
                  >
                    {file.name}
                  </button>
                ))}
              </div>

              {selectedFile && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyCode(selectedFile)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    {copiedFile === selectedFile.name ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadFile(selectedFile)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              )}
            </div>

            {selectedFile ? (
              <div className="dark-scroll max-h-[72vh] overflow-auto bg-[#0B1120] p-4 font-mono text-xs leading-relaxed text-slate-100">
                <table className="w-full border-collapse">
                  <tbody>
                    {codeLines.map((line, i) => (
                      <tr key={i} className="hover:bg-slate-800/40">
                        <td className="w-10 select-none pr-4 text-right text-[11px] text-slate-600 tabular-nums">
                          {i + 1}
                        </td>
                        <td className="whitespace-pre text-slate-200">
                          {line || " "}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-slate-400">
                No Python CLI files loaded.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

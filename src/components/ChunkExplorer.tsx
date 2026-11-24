import React, { useMemo, useState } from "react";
import { Database, FileText, Search } from "lucide-react";
import type { IndexedChunk, StoredDocument } from "../types";

interface ChunkExplorerProps {
  documents: StoredDocument[];
  chunks: IndexedChunk[];
  onOpenUpload: () => void;
  onLoadSamples: () => Promise<void>;
  loadingSamples: boolean;
}

export function ChunkExplorer({
  documents,
  chunks,
  onOpenUpload,
  onLoadSamples,
  loadingSamples,
}: ChunkExplorerProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSource, setSelectedSource] = useState<string>("all");
  const [visibleCount, setVisibleCount] = useState(60);

  const filteredChunks = useMemo(() => {
    return chunks.filter((chunk) => {
      if (selectedSource !== "all" && chunk.source !== selectedSource) {
        return false;
      }
      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      return (
        chunk.text.toLowerCase().includes(q) ||
        chunk.source.toLowerCase().includes(q) ||
        chunk.id.toLowerCase().includes(q)
      );
    });
  }, [chunks, searchTerm, selectedSource]);

  const visibleChunks = useMemo(
    () => filteredChunks.slice(0, visibleCount),
    [filteredChunks, visibleCount]
  );

  const avgChars = useMemo(() => {
    if (chunks.length === 0) return 0;
    const sum = chunks.reduce((acc, c) => acc + c.charCount, 0);
    return Math.round(sum / chunks.length);
  }, [chunks]);

  if (chunks.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200/90 bg-white p-12 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-900 text-white">
          <Database className="h-5 w-5" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          No Vector Chunks Indexed Yet
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
          When you ingest a text or PDF file, DocuMind splits it into overlapping
          windows, computes dense embedding vectors, and stores every chunk with
          page and character metadata.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenUpload}
            className="whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
          >
            Upload Document
          </button>
          <button
            type="button"
            onClick={onLoadSamples}
            disabled={loadingSamples}
            className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            {loadingSamples ? "Indexing Sample Corpus..." : "Load Sample Corpus"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:flex-row lg:items-end">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Indexed Vector Chunks
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Inspect every stored text window, page provenance, character budget,
            and leading embedding dimensions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setVisibleCount(60);
              }}
              placeholder="Filter chunk text or ID..."
              className="w-64 rounded-lg border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={selectedSource}
            onChange={(e) => {
              setSelectedSource(e.target.value);
              setVisibleCount(60);
            }}
            aria-label="Filter by source document"
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
          >
            <option value="all">All documents ({documents.length})</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.name}>
                {doc.name} ({doc.chunkCount})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Total Stored Chunks</div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {chunks.length.toLocaleString()}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Filtered Matches</div>
          <div className="mt-1 font-mono text-xl font-semibold text-blue-600 tabular-nums">
            {filteredChunks.length.toLocaleString()}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Average Chunk Length</div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {avgChars} chars
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">Embedding Dimensions</div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {chunks[0]?.embeddingDims ?? 0}d
          </div>
        </div>
      </div>

      <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        {visibleChunks.map((chunk) => (
          <div
            key={chunk.id}
            className="p-5 transition-colors hover:bg-slate-50/80"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                <FileText className="h-3.5 w-3.5 text-blue-600" />
                <span className="font-mono font-semibold text-slate-900">
                  {chunk.source}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Page {chunk.page}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Chunk #{chunk.chunkIndex}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {chunk.charCount} chars
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                {chunk.id}
              </span>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-800">
              {chunk.text}
            </p>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-slate-500">
                  Vector signature:
                </span>
                <div
                  className="flex items-center gap-1"
                  aria-label="Leading embedding vector weights"
                >
                  {chunk.vectorPreview.map((val, idx) => {
                    const magnitude = Math.min(1, Math.abs(val) * 14);
                    const isPositive = val >= 0;
                    return (
                      <span
                        key={idx}
                        title={`dim[${idx}] = ${val}`}
                        className="inline-block h-3.5 w-3 rounded-[2px]"
                        style={{
                          backgroundColor: isPositive
                            ? `rgba(37, 99, 235, ${0.18 + magnitude * 0.78})`
                            : `rgba(15, 23, 42, ${0.14 + magnitude * 0.68})`,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                [{chunk.vectorPreview.join(", ")}, ...]
              </span>
            </div>
          </div>
        ))}
        {filteredChunks.length === 0 && (
          <div className="p-8 text-center text-sm text-slate-500">
            No chunks match your current filter.
          </div>
        )}
      </div>

      {filteredChunks.length > visibleCount && (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setVisibleCount((n) => n + 60)}
            className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
          >
            Show 60 More ({filteredChunks.length - visibleCount} remaining)
          </button>
          <button
            type="button"
            onClick={() => setVisibleCount(filteredChunks.length)}
            className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
          >
            Show All
          </button>
        </div>
      )}
    </div>
  );
}

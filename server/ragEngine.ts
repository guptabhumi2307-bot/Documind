import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { extractText } from "unpdf";

const STORE_PATH = path.resolve(process.cwd(), "data", "documind_store.json");

export const MODEL_PRICING_PER_1M: Record<
  string,
  { input: number; output: number }
> = {
  "gemini-4-hydrogen": { input: 0.15, output: 0.6 },
};

export interface StoredDocument {
  id: string;
  name: string;
  fileType: string;
  pages: number;
  chunkCount: number;
  charCount: number;
  chunkSize: number;
  overlap: number;
  ingestedAt: string;
  ingestMs: number;
}

export interface StoredChunk {
  id: string;
  docId: string;
  source: string;
  page: number;
  chunkIndex: number;
  text: string;
  charCount: number;
  embedding: number[];
}

export interface TelemetryEntry {
  id: string;
  timestamp: string;
  question: string;
  model: string;
  embeddingModel: string;
  topK: number;
  retrievalMs: number;
  llmMs: number;
  totalMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  topSimilarity: number;
  sourcesUsed: string[];
}

interface StoreData {
  documents: StoredDocument[];
  chunks: StoredChunk[];
  telemetry: TelemetryEntry[];
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function loadStore(): StoreData {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, "utf-8");
      const parsed = JSON.parse(raw) as StoreData;
      return {
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
        telemetry: Array.isArray(parsed.telemetry) ? parsed.telemetry : [],
      };
    }
  } catch (err) {
    console.error("Failed to read store, initializing fresh store:", err);
  }
  return { documents: [], chunks: [], telemetry: [] };
}

function saveStore(data: StoreData): void {
  const dir = path.dirname(STORE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(data), "utf-8");
}

export function splitTextIntoChunks(
  text: string,
  chunkSize = 700,
  overlap = 120
): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const safeSize = Math.max(150, Math.min(2500, chunkSize));
  const safeOverlap = Math.max(0, Math.min(safeSize - 40, overlap));

  const chunks: string[] = [];
  let start = 0;
  const totalLen = cleaned.length;

  while (start < totalLen) {
    let end = Math.min(start + safeSize, totalLen);

    if (end < totalLen) {
      const searchFloor = start + Math.floor(safeSize * 0.8);
      const sentenceBoundary = Math.max(
        cleaned.lastIndexOf(". ", end),
        cleaned.lastIndexOf("? ", end),
        cleaned.lastIndexOf("! ", end)
      );
      if (sentenceBoundary >= searchFloor) {
        end = sentenceBoundary + 1;
      } else {
        const spaceIdx = cleaned.lastIndexOf(" ", end);
        if (spaceIdx >= searchFloor) {
          end = spaceIdx;
        }
      }
    }

    const segment = cleaned.slice(start, end).trim();
    if (segment) {
      chunks.push(segment);
    }

    if (end >= totalLen) break;
    start = Math.max(end - safeOverlap, start + 1);
  }

  return chunks;
}

export async function extractPagesFromBuffer(
  buffer: Buffer,
  filename: string
): Promise<{ fileType: string; pages: Array<{ page: number; text: string }> }> {
  const ext = path.extname(filename).toLowerCase();
  const textExtensions = new Set([".txt", ".md", ".csv", ".log", ".json"]);

  if (textExtensions.has(ext) || !ext) {
    const content = buffer.toString("utf-8").trim();
    return {
      fileType: ext ? ext.slice(1) : "txt",
      pages: content ? [{ page: 1, text: content }] : [],
    };
  }

  if (ext === ".pdf") {
    let pages: Array<{ page: number; text: string }> = [];
    try {
      const result = await extractText(new Uint8Array(buffer), {
        mergePages: false,
      });
      const pageTexts = Array.isArray(result.text)
        ? result.text
        : [String(result.text ?? "")];
      pages = pageTexts
        .map((t, idx) => ({ page: idx + 1, text: t.trim() }))
        .filter((p) => p.text.length > 0);
    } catch (pdfErr) {
      console.warn("unpdf extraction failed, attempting Gemini PDF fallback:", pdfErr);
    }

    // Fallback for scanned/image-only PDFs where no selectable text stream exists
    if (pages.length === 0) {
      if (buffer.byteLength > 10 * 1024 * 1024) {
        throw new Error(
          `No selectable text was found in '${filename}'. Scanned PDFs larger than 10 MB cannot be OCR-extracted automatically.`
        );
      }
      try {
        const ai = getGenAIClient();
        const ocrResponse = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: "application/pdf",
                  data: buffer.toString("base64"),
                },
              },
              {
                text: "Extract all readable text from this PDF document verbatim, preserving section headings and paragraphs. Output only the extracted text.",
              },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        const extracted = (ocrResponse.text ?? "").trim();
        if (extracted) {
          pages = [{ page: 1, text: extracted }];
        }
      } catch (ocrErr) {
        const reason =
          ocrErr instanceof Error ? ocrErr.message : "PDF parsing failed.";
        throw new Error(
          `Could not extract text from '${filename}' (the PDF may be password-protected, corrupted, or unsupported): ${reason}`
        );
      }
    }

    return { fileType: "pdf", pages };
  }

  throw new Error(
    `Unsupported file extension '${ext}'. Supported formats: .pdf, .txt, .md, .csv, .json, .log.`
  );
}

export interface EmbedProgress {
  phase: "embedding" | "rate_limit_wait";
  embeddedChunks: number;
  totalChunks: number;
  waitSeconds?: number;
}

export interface IngestJob {
  id: string;
  fileName: string;
  fileType: string;
  pages: number;
  totalChunks: number;
  embeddedChunks: number;
  status: "extracting" | "embedding" | "rate_limit_wait" | "completed" | "failed";
  message: string;
  waitSeconds?: number;
  document?: StoredDocument;
  error?: string;
  startedAt: number;
}

const ingestJobs = new Map<string, IngestJob>();

export function getIngestJob(jobId: string): IngestJob | null {
  return ingestJobs.get(jobId) ?? null;
}

function formatApiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) {
      return String(parsed.error.message);
    }
  } catch {
    // not JSON, continue
  }
  return raw;
}

function parseRetryDelayMs(err: unknown, attempt: number): number {
  const raw = err instanceof Error ? err.message : String(err);
  const match =
    raw.match(/retry in\s+([0-9]+(?:\.[0-9]+)?)s/i) ||
    raw.match(/"retryDelay"\s*:\s*"([0-9]+(?:\.[0-9]+)?)s"/i);
  if (match) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(75_000, Math.ceil(secs * 1000) + 1500);
    }
  }
  return Math.min(60_000, 2000 * Math.pow(2, attempt - 1));
}

async function embedSingleChunkWithRetry(
  ai: GoogleGenAI,
  chunkText: string,
  idx: number,
  controls: {
    waitForCooldown: () => Promise<void>;
    triggerCooldown: (waitMs: number) => void;
  }
): Promise<number[]> {
  const maxAttempts = 10;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await controls.waitForCooldown();
    try {
      const result = await ai.models.embedContent({
        model: "gemini-embedding-2",
        contents: chunkText,
      });
      const values = result.embeddings?.[0]?.values;
      if (!values || values.length === 0) {
        throw new Error(`Received empty embedding vector for chunk #${idx}.`);
      }
      return values;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isRateLimit =
        msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED");
      const isTransient =
        isRateLimit ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("ECONNRESET") ||
        msg.includes("fetch failed");

      if (!isTransient || attempt === maxAttempts) {
        throw new Error(formatApiErrorMessage(err));
      }

      if (isRateLimit) {
        const waitMs = parseRetryDelayMs(err, attempt);
        controls.triggerCooldown(waitMs);
      } else {
        const delayMs = 500 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw new Error(`Failed to embed chunk #${idx}.`);
}

async function embedTexts(
  texts: string[],
  onProgress?: (progress: EmbedProgress) => void
): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getGenAIClient();
  const vectors: number[][] = new Array(texts.length);

  // Use gentler concurrency for multi-page documents to smooth RPM bursts
  const concurrency = texts.length > 40 ? 2 : 4;
  let nextIndex = 0;
  let completed = 0;
  let cooldownUntil = 0;

  const waitForCooldown = async () => {
    while (true) {
      const remaining = cooldownUntil - Date.now();
      if (remaining <= 0) return;
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(remaining, 1000))
      );
    }
  };

  const triggerCooldown = (waitMs: number) => {
    const target = Date.now() + waitMs;
    if (target > cooldownUntil) {
      cooldownUntil = target;
      onProgress?.({
        phase: "rate_limit_wait",
        embeddedChunks: completed,
        totalChunks: texts.length,
        waitSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
      });
    }
  };

  async function worker() {
    while (nextIndex < texts.length) {
      const idx = nextIndex++;
      vectors[idx] = await embedSingleChunkWithRetry(ai, texts[idx], idx, {
        waitForCooldown,
        triggerCooldown,
      });
      completed++;
      onProgress?.({
        phase: "embedding",
        embeddedChunks: completed,
        totalChunks: texts.length,
      });
    }
  }

  const workerCount = Math.min(concurrency, texts.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return vectors;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  const sim = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, sim));
}

function buildPendingChunks(params: {
  docId: string;
  name: string;
  pages: Array<{ page: number; text: string }>;
  chunkSize: number;
  overlap: number;
}) {
  const pendingChunks: Array<Omit<StoredChunk, "embedding">> = [];
  let runningIdx = 0;
  let totalChars = 0;

  for (const p of params.pages) {
    totalChars += p.text.length;
    const pieces = splitTextIntoChunks(
      p.text,
      params.chunkSize,
      params.overlap
    );
    for (const piece of pieces) {
      const digest = crypto
        .createHash("sha256")
        .update(`${params.docId}:${p.page}:${runningIdx}:${piece}`)
        .digest("hex")
        .slice(0, 14);
      pendingChunks.push({
        id: `${params.docId}_${digest}`,
        docId: params.docId,
        source: params.name,
        page: p.page,
        chunkIndex: runningIdx,
        text: piece,
        charCount: piece.length,
      });
      runningIdx++;
    }
  }

  return { pendingChunks, totalChars };
}

function persistIngestedDocument(params: {
  docId: string;
  name: string;
  fileType: string;
  pagesCount: number;
  totalChars: number;
  chunkSize: number;
  overlap: number;
  storedChunks: StoredChunk[];
  startMs: number;
}): StoredDocument {
  const ingestMs = Math.round((performance.now() - params.startMs) * 100) / 100;
  const newDoc: StoredDocument = {
    id: params.docId,
    name: params.name,
    fileType: params.fileType,
    pages: params.pagesCount,
    chunkCount: params.storedChunks.length,
    charCount: params.totalChars,
    chunkSize: params.chunkSize,
    overlap: params.overlap,
    ingestedAt: new Date().toISOString(),
    ingestMs,
  };

  const store = loadStore();
  // Replace existing document with exact same filename to match Chroma upsert semantics
  const existing = store.documents.find((d) => d.name === params.name);
  if (existing) {
    store.documents = store.documents.filter((d) => d.id !== existing.id);
    store.chunks = store.chunks.filter((c) => c.docId !== existing.id);
  }

  store.documents.unshift(newDoc);
  store.chunks.push(...params.storedChunks);
  saveStore(store);

  return newDoc;
}

export async function ingestDocumentPages(params: {
  name: string;
  fileType: string;
  pages: Array<{ page: number; text: string }>;
  chunkSize?: number;
  overlap?: number;
  onProgress?: (progress: EmbedProgress) => void;
}): Promise<StoredDocument> {
  const startMs = performance.now();
  const chunkSize = params.chunkSize ?? 700;
  const overlap = params.overlap ?? 120;

  if (params.pages.length === 0) {
    throw new Error(`No readable text was found in ${params.name}.`);
  }

  const docId = crypto
    .createHash("sha256")
    .update(`${params.name}:${Date.now()}:${Math.random()}`)
    .digest("hex")
    .slice(0, 12);

  const { pendingChunks, totalChars } = buildPendingChunks({
    docId,
    name: params.name,
    pages: params.pages,
    chunkSize,
    overlap,
  });

  if (pendingChunks.length === 0) {
    throw new Error(`Document ${params.name} produced zero text chunks.`);
  }

  const embeddings = await embedTexts(
    pendingChunks.map((c) => c.text),
    params.onProgress
  );
  const storedChunks: StoredChunk[] = pendingChunks.map((c, idx) => ({
    ...c,
    embedding: embeddings[idx],
  }));

  return persistIngestedDocument({
    docId,
    name: params.name,
    fileType: params.fileType,
    pagesCount: params.pages.length,
    totalChars,
    chunkSize,
    overlap,
    storedChunks,
    startMs,
  });
}

export function startDocumentIngestJob(params: {
  name: string;
  fileType: string;
  pages: Array<{ page: number; text: string }>;
  chunkSize?: number;
  overlap?: number;
}): IngestJob {
  const chunkSize = params.chunkSize ?? 700;
  const overlap = params.overlap ?? 120;

  if (params.pages.length === 0) {
    throw new Error(`No readable text was found in ${params.name}.`);
  }

  const docId = crypto
    .createHash("sha256")
    .update(`${params.name}:${Date.now()}:${Math.random()}`)
    .digest("hex")
    .slice(0, 12);

  const { pendingChunks, totalChars } = buildPendingChunks({
    docId,
    name: params.name,
    pages: params.pages,
    chunkSize,
    overlap,
  });

  if (pendingChunks.length === 0) {
    throw new Error(`Document ${params.name} produced zero text chunks.`);
  }

  const jobId = crypto.randomUUID().slice(0, 12);
  const job: IngestJob = {
    id: jobId,
    fileName: params.name,
    fileType: params.fileType,
    pages: params.pages.length,
    totalChunks: pendingChunks.length,
    embeddedChunks: 0,
    status: "embedding",
    message: `Embedding ${pendingChunks.length} chunks across ${params.pages.length} pages...`,
    startedAt: Date.now(),
  };

  ingestJobs.set(jobId, job);

  // Prune old completed jobs beyond the 20 most recent
  if (ingestJobs.size > 20) {
    const oldestKey = ingestJobs.keys().next().value;
    if (oldestKey) ingestJobs.delete(oldestKey);
  }

  const startMs = performance.now();
  void embedTexts(
    pendingChunks.map((c) => c.text),
    (progress) => {
      const current = ingestJobs.get(jobId);
      if (!current) return;
      current.embeddedChunks = progress.embeddedChunks;
      if (progress.phase === "rate_limit_wait") {
        current.status = "rate_limit_wait";
        current.waitSeconds = progress.waitSeconds;
        current.message = `Free-tier embedding quota reached (100 req/min). Automatically resuming chunk ${progress.embeddedChunks + 1}/${progress.totalChunks} in ~${progress.waitSeconds}s...`;
      } else {
        current.status = "embedding";
        current.waitSeconds = undefined;
        current.message = `Embedding chunk ${progress.embeddedChunks} of ${progress.totalChunks}...`;
      }
    }
  )
    .then((embeddings) => {
      const storedChunks: StoredChunk[] = pendingChunks.map((c, idx) => ({
        ...c,
        embedding: embeddings[idx],
      }));
      const doc = persistIngestedDocument({
        docId,
        name: params.name,
        fileType: params.fileType,
        pagesCount: params.pages.length,
        totalChars,
        chunkSize,
        overlap,
        storedChunks,
        startMs,
      });
      const current = ingestJobs.get(jobId);
      if (current) {
        current.status = "completed";
        current.embeddedChunks = pendingChunks.length;
        current.document = doc;
        current.message = `Indexed ${doc.chunkCount} chunks across ${doc.pages} pages.`;
      }
    })
    .catch((err) => {
      const current = ingestJobs.get(jobId);
      if (current) {
        current.status = "failed";
        current.error = formatApiErrorMessage(err);
        current.message = current.error;
      }
    });

  return job;
}

export async function queryRagPipeline(params: {
  question: string;
  topK?: number;
}) {
  const totalStart = performance.now();
  const question = params.question.trim();
  if (!question) {
    throw new Error("Question cannot be empty.");
  }

  const store = loadStore();
  if (store.chunks.length === 0) {
    throw new Error(
      "Vector store is empty. Upload a TXT/PDF document or load the sample corpus first."
    );
  }

  const topK = Math.max(1, Math.min(10, params.topK ?? 4));

  // 1. Embed query & rank chunks via cosine similarity
  const retrievalStart = performance.now();
  const [queryVec] = await embedTexts([question]);
  const ranked = store.chunks
    .map((chunk) => ({
      chunk,
      similarity: cosineSimilarity(queryVec, chunk.embedding),
    }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);
  const retrievalMs = Math.round((performance.now() - retrievalStart) * 100) / 100;

  // 2. Build strict grounded context prompt
  const contextBlocks = ranked.map(
    (item, idx) =>
      `[Source ${idx + 1}: ${item.chunk.source}, page ${item.chunk.page}, chunk #${item.chunk.chunkIndex}, similarity=${item.similarity.toFixed(4)}]\n${item.chunk.text}`
  );

  const systemInstruction =
    "You are DocuMind, a precise document Q&A assistant. " +
    "Answer the user's question strictly using the provided document excerpts. " +
    "Cite sources inline as [Source 1], [Source 2], etc. " +
    "If the provided excerpts do not contain enough information to answer, clearly state what is missing without inventing facts.";

  const modelName = "gemini-4-hydrogen";
  const ai = getGenAIClient();

  const llmStart = performance.now();
  const response = await ai.models.generateContent({
    model: modelName,
    contents: `Context excerpts:\n${contextBlocks.join("\n\n---\n\n")}\n\nQuestion: ${question}`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });
  const llmMs = Math.round((performance.now() - llmStart) * 100) / 100;
  const totalMs = Math.round((performance.now() - totalStart) * 100) / 100;

  const usage = response.usageMetadata;
  const promptTokens = usage?.promptTokenCount ?? 0;
  const completionTokens = usage?.candidatesTokenCount ?? 0;
  const totalTokens = usage?.totalTokenCount ?? promptTokens + completionTokens;

  const rates = MODEL_PRICING_PER_1M[modelName];
  const estimatedCostUsd = Number(
    (
      (promptTokens / 1_000_000) * rates.input +
      (completionTokens / 1_000_000) * rates.output
    ).toFixed(8)
  );

  const telemetryEntry: TelemetryEntry = {
    id: crypto.randomUUID().slice(0, 8),
    timestamp: new Date().toISOString(),
    question,
    model: modelName,
    embeddingModel: "gemini-embedding-2",
    topK,
    retrievalMs,
    llmMs,
    totalMs,
    promptTokens,
    completionTokens,
    totalTokens,
    estimatedCostUsd,
    topSimilarity: Number((ranked[0]?.similarity ?? 0).toFixed(4)),
    sourcesUsed: Array.from(new Set(ranked.map((r) => r.chunk.source))),
  };

  store.telemetry.unshift(telemetryEntry);
  saveStore(store);

  return {
    answer: response.text ?? "",
    retrievedChunks: ranked.map((r, idx) => ({
      ref: idx + 1,
      id: r.chunk.id,
      docId: r.chunk.docId,
      source: r.chunk.source,
      page: r.chunk.page,
      chunkIndex: r.chunk.chunkIndex,
      charCount: r.chunk.charCount,
      similarity: Number(r.similarity.toFixed(4)),
      text: r.chunk.text,
    })),
    telemetry: telemetryEntry,
  };
}

export function getPublicState() {
  const store = loadStore();
  return {
    documents: store.documents,
    chunks: store.chunks.map((c) => ({
      id: c.id,
      docId: c.docId,
      source: c.source,
      page: c.page,
      chunkIndex: c.chunkIndex,
      charCount: c.charCount,
      text: c.text,
      embeddingDims: c.embedding.length,
      vectorPreview: c.embedding.slice(0, 6).map((v) => Number(v.toFixed(4))),
    })),
    telemetry: store.telemetry,
  };
}

export function deleteDocumentById(docId: string): boolean {
  const store = loadStore();
  const prevLen = store.documents.length;
  store.documents = store.documents.filter((d) => d.id !== docId);
  store.chunks = store.chunks.filter((c) => c.docId !== docId);
  if (store.documents.length === prevLen) return false;
  saveStore(store);
  return true;
}

export function clearTelemetryHistory(): void {
  const store = loadStore();
  store.telemetry = [];
  saveStore(store);
}

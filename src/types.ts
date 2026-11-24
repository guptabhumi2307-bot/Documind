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

export interface IndexedChunk {
  id: string;
  docId: string;
  source: string;
  page: number;
  chunkIndex: number;
  charCount: number;
  text: string;
  embeddingDims: number;
  vectorPreview: number[];
}

export interface RetrievedChunk {
  ref: number;
  id: string;
  docId: string;
  source: string;
  page: number;
  chunkIndex: number;
  charCount: number;
  similarity: number;
  text: string;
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

export interface PythonCliFile {
  name: string;
  content: string;
}

export interface RagQueryResult {
  answer: string;
  retrievedChunks: RetrievedChunk[];
  telemetry: TelemetryEntry;
}

export interface AppStatePayload {
  documents: StoredDocument[];
  chunks: IndexedChunk[];
  telemetry: TelemetryEntry[];
  pythonFiles: PythonCliFile[];
}

export interface IngestJobStatus {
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
}

export type ActiveTab = "workbench" | "chunks" | "guide" | "telemetry";

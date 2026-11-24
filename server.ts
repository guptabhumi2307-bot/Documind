import "dotenv/config";
import express from "express";
import fs from "fs";
import multer from "multer";
import path from "path";
import { createServer as createViteServer } from "vite";
import {
  clearTelemetryHistory,
  deleteDocumentById,
  extractPagesFromBuffer,
  getIngestJob,
  getPublicState,
  ingestDocumentPages,
  queryRagPipeline,
  startDocumentIngestJob,
} from "./server/ragEngine.ts";
import { SAMPLE_DOCUMENTS } from "./server/sampleDocs.ts";

const PORT = 3000;
const app = express();

app.use(express.json({ limit: "10mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function readPythonCliFiles() {
  const cliDir = path.resolve(process.cwd(), "python_cli");
  if (!fs.existsSync(cliDir)) return [];
  const order = [
    "requirements.txt",
    ".env.example",
    "config.py",
    "ingest.py",
    "query.py",
    "telemetry.py",
    "documind.py",
    "README.md",
  ];
  return order
    .filter((filename) => fs.existsSync(path.join(cliDir, filename)))
    .map((filename) => ({
      name: filename,
      content: fs.readFileSync(path.join(cliDir, filename), "utf-8"),
    }));
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// Fetch current indexed corpus, chunks, telemetry, and Python CLI files
app.get("/api/state", (_req, res) => {
  try {
    const state = getPublicState();
    const pythonFiles = readPythonCliFiles();
    res.json({ ...state, pythonFiles });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to load application state.",
    });
  }
});

// Upload .txt, .md, or .pdf file
app.post("/api/documents/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded." });
      return;
    }
    const chunkSize = Number(req.body?.chunkSize) || 700;
    const overlap = Number(req.body?.overlap) || 120;
    const isAsync =
      req.query.async === "1" || req.query.async === "true";

    const extracted = await extractPagesFromBuffer(
      req.file.buffer,
      req.file.originalname
    );

    if (isAsync) {
      const job = startDocumentIngestJob({
        name: req.file.originalname,
        fileType: extracted.fileType,
        pages: extracted.pages,
        chunkSize,
        overlap,
      });
      res.status(202).json({ job });
      return;
    }

    const doc = await ingestDocumentPages({
      name: req.file.originalname,
      fileType: extracted.fileType,
      pages: extracted.pages,
      chunkSize,
      overlap,
    });
    res.json({ document: doc });
  } catch (err) {
    console.error("Upload ingest error:", err);
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to ingest uploaded file.",
    });
  }
});

// Poll background document ingestion job progress
app.get("/api/jobs/:jobId", (req, res) => {
  const job = getIngestJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: "Ingestion job not found." });
    return;
  }
  res.json({ job });
});

// Ingest pasted raw text or markdown
app.post("/api/documents/text", async (req, res) => {
  try {
    const title = String(req.body?.title ?? "").trim() || "untitled_note.txt";
    const content = String(req.body?.content ?? "").trim();
    const chunkSize = Number(req.body?.chunkSize) || 700;
    const overlap = Number(req.body?.overlap) || 120;

    if (!content) {
      res.status(400).json({ error: "Document text cannot be empty." });
      return;
    }

    const doc = await ingestDocumentPages({
      name: title.endsWith(".txt") || title.endsWith(".md") ? title : `${title}.txt`,
      fileType: title.endsWith(".md") ? "md" : "txt",
      pages: [{ page: 1, text: content }],
      chunkSize,
      overlap,
    });
    res.json({ document: doc });
  } catch (err) {
    console.error("Text ingest error:", err);
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to ingest document text.",
    });
  }
});

// Load built-in sample documents into the vector store
app.post("/api/documents/load-samples", async (req, res) => {
  try {
    const chunkSize = Number(req.body?.chunkSize) || 700;
    const overlap = Number(req.body?.overlap) || 120;
    const ingested = [];

    for (const sample of SAMPLE_DOCUMENTS) {
      const doc = await ingestDocumentPages({
        name: sample.title,
        fileType: sample.fileType,
        pages: [{ page: 1, text: sample.content }],
        chunkSize,
        overlap,
      });
      ingested.push(doc);
    }

    res.json({ documents: ingested });
  } catch (err) {
    console.error("Sample ingest error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to load sample corpus.",
    });
  }
});

// Delete a document and its vector chunks
app.delete("/api/documents/:id", (req, res) => {
  const deleted = deleteDocumentById(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  res.json({ ok: true });
});

// Query the RAG pipeline
app.post("/api/query", async (req, res) => {
  try {
    const question = String(req.body?.question ?? "");
    const topK = Number(req.body?.topK) || 4;
    const result = await queryRagPipeline({ question, topK });
    res.json(result);
  } catch (err) {
    console.error("RAG query error:", err);
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to answer question.",
    });
  }
});

// Clear telemetry history
app.delete("/api/telemetry", (_req, res) => {
  clearTelemetryHistory();
  res.json({ ok: true });
});

// Ensure multer and API errors always return JSON instead of HTML
app.use(
  "/api",
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    res.status(400).json({ error: message });
  }
);

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`DocuMind server running at http://localhost:${PORT}`);
  });
}

startServer();

from __future__ import annotations

import argparse
from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from config import DEFAULT_CHUNK_OVERLAP, DEFAULT_CHUNK_SIZE, DEFAULT_TOP_K
from ingest import get_chroma_collection, ingest_file
from query import ask_question
from telemetry import load_telemetry_history

console = Console()


def cmd_ingest(args: argparse.Namespace) -> None:
    result = ingest_file(args.path, chunk_size=args.chunk_size, overlap=args.overlap)
    console.print(
        f"[green]Indexed[/green] {result['file']} "
        f"({result['pages']} pages, {result['chunks_indexed']} chunks). "
        f"Total chunks in ChromaDB: {result['collection_total']}."
    )


def render_rag_response(question: str, top_k: int) -> None:
    res = ask_question(question, top_k=top_k)
    console.print(Panel(res.answer, title="Answer", border_style="blue"))

    chunk_table = Table(title="Retrieved Context Chunks")
    chunk_table.add_column("Ref", style="cyan")
    chunk_table.add_column("Source")
    chunk_table.add_column("Page", justify="right")
    chunk_table.add_column("Similarity", justify="right")
    chunk_table.add_column("Snippet")

    for idx, ch in enumerate(res.chunks, start=1):
        snippet = ch.text[:100] + ("..." if len(ch.text) > 100 else "")
        chunk_table.add_row(f"[{idx}]", ch.source, str(ch.page), f"{ch.similarity:.4f}", snippet)
    console.print(chunk_table)

    t = res.telemetry
    console.print(
        f"[dim]Latency: {t.total_ms:.1f} ms (retrieval {t.retrieval_ms:.1f} ms · llm {t.llm_ms:.1f} ms) | "
        f"Tokens: {t.total_tokens} ({t.prompt_tokens} in / {t.completion_tokens} out) | "
        f"Est. Cost: ${t.estimated_cost_usd:.6f}[/dim]"
    )


def cmd_ask(args: argparse.Namespace) -> None:
    render_rag_response(args.question, top_k=args.top_k)


def cmd_chat(args: argparse.Namespace) -> None:
    console.print("[bold]DocuMind Interactive Chat[/bold] — type 'exit' to quit.")
    while True:
        try:
            q = console.input("\n[bold blue]Question>[/bold blue] ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not q or q.lower() in {"exit", "quit"}:
            break
        render_rag_response(q, top_k=args.top_k)


def cmd_stats(_: argparse.Namespace) -> None:
    records = load_telemetry_history()
    if not records:
        console.print("No requests logged yet.")
        return

    table = Table(title="DocuMind Telemetry Ledger")
    table.add_column("Timestamp")
    table.add_column("Question", max_width=40)
    table.add_column("Total ms", justify="right")
    table.add_column("Tokens", justify="right")
    table.add_column("Est. Cost (USD)", justify="right")

    total_tokens = 0
    total_cost = 0.0
    for r in records:
        total_tokens += r.total_tokens
        total_cost += r.estimated_cost_usd
        table.add_row(
            r.timestamp[:19],
            r.question[:40],
            f"{r.total_ms:.1f}",
            str(r.total_tokens),
            f"${r.estimated_cost_usd:.6f}",
        )
    console.print(table)
    console.print(
        f"[bold]Totals:[/bold] {len(records)} requests · {total_tokens} tokens · ${total_cost:.6f} USD · "
        f"Indexed chunks: {get_chroma_collection().count()}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(prog="documind", description="DocuMind RAG CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_ingest = sub.add_parser("ingest", help="Ingest a .txt, .md, or .pdf file into ChromaDB")
    p_ingest.add_argument("path", help="Path to the document")
    p_ingest.add_argument("--chunk-size", type=int, default=DEFAULT_CHUNK_SIZE)
    p_ingest.add_argument("--overlap", type=int, default=DEFAULT_CHUNK_OVERLAP)
    p_ingest.set_defaults(func=cmd_ingest)

    p_ask = sub.add_parser("ask", help="Ask a single question against indexed documents")
    p_ask.add_argument("question", help="Your question in quotes")
    p_ask.add_argument("--top-k", type=int, default=DEFAULT_TOP_K)
    p_ask.set_defaults(func=cmd_ask)

    p_chat = sub.add_parser("chat", help="Start an interactive Q&A session")
    p_chat.add_argument("--top-k", type=int, default=DEFAULT_TOP_K)
    p_chat.set_defaults(func=cmd_chat)

    p_stats = sub.add_parser("stats", help="Display recorded latency, token, and cost logs")
    p_stats.set_defaults(func=cmd_stats)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()

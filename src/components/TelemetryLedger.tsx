import React from "react";
import { Activity, Trash2 } from "lucide-react";
import type { TelemetryEntry } from "../types";

interface TelemetryLedgerProps {
  telemetry: TelemetryEntry[];
  onClearTelemetry: () => Promise<void>;
  onGoToWorkbench: () => void;
}

export function TelemetryLedger({
  telemetry,
  onClearTelemetry,
  onGoToWorkbench,
}: TelemetryLedgerProps) {
  const totals = telemetry.reduce(
    (acc, entry) => {
      acc.requests += 1;
      acc.totalTokens += entry.totalTokens;
      acc.promptTokens += entry.promptTokens;
      acc.completionTokens += entry.completionTokens;
      acc.totalCost += entry.estimatedCostUsd;
      acc.totalLatency += entry.totalMs;
      acc.totalRetrieval += entry.retrievalMs;
      acc.totalLlm += entry.llmMs;
      return acc;
    },
    {
      requests: 0,
      totalTokens: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalCost: 0,
      totalLatency: 0,
      totalRetrieval: 0,
      totalLlm: 0,
    }
  );

  const avgLatency =
    totals.requests > 0 ? totals.totalLatency / totals.requests : 0;
  const avgRetrieval =
    totals.requests > 0 ? totals.totalRetrieval / totals.requests : 0;
  const avgLlm = totals.requests > 0 ? totals.totalLlm / totals.requests : 0;

  const recentEntries = telemetry.slice(0, 8);
  const maxTotalMs = Math.max(
    1,
    ...recentEntries.map((item) => item.totalMs)
  );

  if (telemetry.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200/90 bg-white p-12 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-900 text-white">
          <Activity className="h-5 w-5" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          No Requests Recorded Yet
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
          Every question submitted through DocuMind logs retrieval duration,
          LLM generation time, input/output token counts, and approximate USD
          cost.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={onGoToWorkbench}
            className="whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
          >
            Ask First Question
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Request Telemetry &amp; Cost Ledger
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Measured wall-clock timing, API token usage, and estimated USD cost
            per RAG query ($0.15 / 1M input · $0.60 / 1M output).
          </p>
        </div>
        <button
          type="button"
          onClick={onClearTelemetry}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear Ledger
        </button>
      </div>

      <div className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-5">
          <div className="text-xs text-slate-500">Logged Requests</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totals.requests}
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
            Avg top sim {(telemetry.reduce((s, t) => s + t.topSimilarity, 0) / totals.requests).toFixed(4)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Avg. End-to-End Latency</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {avgLatency.toFixed(0)} ms
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
            {avgRetrieval.toFixed(0)} ms search · {avgLlm.toFixed(0)} ms LLM
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Cumulative Tokens</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totals.totalTokens.toLocaleString()}
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
            {totals.promptTokens.toLocaleString()} in ·{" "}
            {totals.completionTokens.toLocaleString()} out
          </div>
        </div>
        <div className="bg-[#0B1120] p-5 text-white">
          <div className="text-xs text-slate-400">Estimated Total Spend</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-white tabular-nums">
            ${totals.totalCost.toFixed(6)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-blue-400 tabular-nums">
            gemini-4-hydrogen metered
          </div>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Latency Breakdown (Recent {recentEntries.length} Queries)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Comparing local vector cosine search against remote LLM generation
              time.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-slate-900" />
              Vector Retrieval
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-blue-600" />
              LLM Generation
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {recentEntries.map((row) => {
            const retrievalPct = (row.retrievalMs / maxTotalMs) * 100;
            const llmPct = (row.llmMs / maxTotalMs) * 100;
            return (
              <div key={row.id} className="grid grid-cols-12 items-center gap-3">
                <div className="col-span-5 truncate text-xs font-medium text-slate-700 sm:col-span-4">
                  {row.question}
                </div>
                <div className="col-span-5 sm:col-span-6">
                  <div className="flex h-3 w-full overflow-hidden rounded-sm bg-slate-100">
                    <div
                      className="bg-slate-900 transition-all duration-300"
                      style={{ width: `${Math.max(1.5, retrievalPct)}%` }}
                      title={`Retrieval: ${row.retrievalMs.toFixed(1)} ms`}
                    />
                    <div
                      className="bg-blue-600 transition-all duration-300"
                      style={{ width: `${Math.max(1.5, llmPct)}%` }}
                      title={`LLM: ${row.llmMs.toFixed(1)} ms`}
                    />
                  </div>
                </div>
                <div className="col-span-2 text-right font-mono text-xs font-medium text-slate-800 tabular-nums">
                  {row.totalMs.toFixed(0)} ms
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-slate-600">
              <th className="px-4 py-3.5 font-semibold">Timestamp</th>
              <th className="px-4 py-3.5 font-semibold">Question</th>
              <th className="px-4 py-3.5 text-right font-semibold">
                Retrieval
              </th>
              <th className="px-4 py-3.5 text-right font-semibold">LLM</th>
              <th className="px-4 py-3.5 text-right font-semibold">Total</th>
              <th className="px-4 py-3.5 text-right font-semibold">
                Prompt Tok
              </th>
              <th className="px-4 py-3.5 text-right font-semibold">
                Output Tok
              </th>
              <th className="px-4 py-3.5 text-right font-semibold">Top Sim</th>
              <th className="px-4 py-3.5 text-right font-semibold">
                Est. Cost
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {telemetry.map((row) => (
              <tr
                key={row.id}
                className="transition-colors hover:bg-blue-50/30"
              >
                <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-500 tabular-nums">
                  {new Date(row.timestamp).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </td>
                <td className="max-w-xs truncate px-4 py-3 font-medium text-slate-900">
                  {row.question}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                  {row.retrievalMs.toFixed(1)} ms
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                  {row.llmMs.toFixed(1)} ms
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                  {row.totalMs.toFixed(1)} ms
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                  {row.promptTokens.toLocaleString()}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                  {row.completionTokens.toLocaleString()}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-medium text-emerald-700 tabular-nums">
                  {row.topSimilarity.toFixed(4)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                  ${row.estimatedCostUsd.toFixed(6)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

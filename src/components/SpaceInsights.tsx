import { useCallback, useEffect, useState } from "react";
import type { Os } from "@bindings/Os";
import type { PingResponse } from "@bindings/PingResponse";
import type { SpaceInsightsSummary } from "@bindings/SpaceInsightsSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { fmt } from "../lib/format";
import { PlanCard, PlanStatus, usePlanFlow } from "../pages/LivePlan";

const cleanupIds: Record<Os, readonly string[]> = {
  macos: ["user-caches", "xcode-derived-data", "xcode-documentation-cache", "simulator-caches"],
  windows: ["user-temp", "directx-shader-cache"],
  linux: ["user-caches", "legacy-thumbnail-cache"],
};

export function InsightRows({ summary, os, canPreview, busy, onPreview }: {
  summary: SpaceInsightsSummary; os: Os; canPreview: boolean; busy: boolean; onPreview: (id: string) => void;
}) {
  if (!summary.supported) return <p className="sto-note">Known-space measurements are unavailable on this device.</p>;
  return <>
    <p className="sto-note">
      {summary.complete ? "Measurements completed." : "Some locations are incomplete or unavailable."} Measured locations can overlap and are not added to volume totals.
    </p>
    <p className="sto-note">To preview eligible files, first grant and scan a folder covering the location, including hidden files if needed. Only scanned files are included; preview sizes are logical bytes, not guaranteed reclaimed space.</p>
    {summary.items.map((item) => {
      const eligible = cleanupIds[os].includes(item.id);
      const available = item.status === "measured" || item.status === "partial";
      const size = item.bytes === undefined ? "Unavailable" : `${item.status === "partial" ? "At least " : ""}${fmt(item.bytes)}`;
      return <div key={item.id} className="sto-others">
        <b>{item.label}</b> <span>{item.location}</span>
        <p className="sto-note">{size} · {item.status} · {item.sizeBasis} bytes · {item.fileCount.toLocaleString()} files{item.note ? ` · ${item.note}` : ""}</p>
        {eligible && canPreview
          ? <button className="btn sm" disabled={busy || !available} onClick={() => onPreview(item.id)}>Preview cleanup</button>
          : <span className="sto-note">{eligible ? "Cleanup preview requires a newer backend" : "Measurement only"}</span>}
      </div>;
    })}
  </>;
}

export function SpaceInsights({ ping }: { ping?: PingResponse | null }) {
  const supported = hasCommand(ping, "space_insights");
  const canPreview = hasCommand(ping, "space_insights_preview");
  const [summary, setSummary] = useState<SpaceInsightsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!supported) return;
    setLoading(true);
    try {
      setSummary(await api.spaceInsights());
      setError(null);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setLoading(false);
    }
  }, [supported]);
  const flow = usePlanFlow(() => { void reload(); });
  useEffect(() => { void reload(); }, [reload]);

  if (!supported || !ping) return null;
  return <section className="sto ovx-access" aria-labelledby="space-insights-title" aria-busy={loading}>
    <div className="sto-head">
      <h2 id="space-insights-title">Known storage locations</h2>
      <button className="btn sm" disabled={loading} onClick={() => { void reload(); }}>{loading ? "Measuring…" : "Refresh"}</button>
    </div>
    {error && <p className="sto-note" role="alert">Couldn’t measure known locations. {error}</p>}
    {!summary && !error && <p className="sto-note">Measuring known locations… Large folders can take longer.</p>}
    {summary && <InsightRows summary={summary} os={ping.os} canPreview={canPreview} busy={flow.busy || !!flow.operationId}
      onPreview={(id) => { void flow.preview(() => api.spaceInsightsPreview({ ids: [id] })); }} />}
    <PlanStatus flow={flow} runningLabel="Moving selected files to Trash" />
    <PlanCard flow={flow} />
  </section>;
}

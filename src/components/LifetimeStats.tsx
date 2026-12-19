import type { ReactNode } from "react";
import type { LifetimeTotals } from "@bindings/LifetimeTotals";
import { LifetimeBytes } from "./LifetimeBytes";

/** Lifetime totals as Settings rows: what FilePorter has done for you since it was installed. */
export function LifetimeStats({ lifetime }: { lifetime: LifetimeTotals }) {
  const rows: [string, string, ReactNode][] = [
    ["Space freed", "Since you started using FilePorter", <LifetimeBytes value={lifetime.bytesFreed} />],
    ["Duplicates removed", "Extra copies moved out of the way", lifetime.duplicatesRemoved.toLocaleString()],
    ["Files organised", "Moved or renamed into place", lifetime.filesOrganised.toLocaleString()],
  ];
  return <>
    {rows.map(([title, hint, value]) => (
      <div className="st-row set-stat" key={title}>
        <div className="st-row-text"><span className="st-row-title">{title}</span><span className="st-row-hint">{hint}</span></div>
        <div className="st-row-ctl"><b className="st-value">{value}</b></div>
      </div>
    ))}
  </>;
}

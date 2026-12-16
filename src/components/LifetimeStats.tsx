import type { LifetimeTotals } from "@bindings/LifetimeTotals";
import { LifetimeBytes } from "./LifetimeBytes";

export function LifetimeStats({ lifetime }: { lifetime: LifetimeTotals }) {
  return <div className="set-stats">
    <div><b><LifetimeBytes value={lifetime.bytesFreed} /></b><span>space freed</span></div>
    <div><b>{lifetime.duplicatesRemoved.toLocaleString()}</b><span>duplicates removed</span></div>
    <div><b>{lifetime.filesOrganised.toLocaleString()}</b><span>files organised</span></div>
  </div>;
}

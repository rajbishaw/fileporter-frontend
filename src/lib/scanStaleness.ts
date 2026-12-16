export function staleScanMessages(changedSinceScan: number | undefined, observedChange = false) {
  const changed = observedChange || (changedSinceScan ?? 0) > 0;
  return changed
    ? { status: "Out of date", overview: "Files changed · Rescan", scan: "Files have changed since your last scan." }
    : { status: "May be outdated", overview: "Scan may be outdated · Rescan", scan: "Your scan may be outdated. Rescan to check for changes." };
}

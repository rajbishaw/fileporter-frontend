import { useEffect, useState } from "react";
import { api } from "../backend/api";
import { useApp } from "../state/AppContext";

export function KeepAwakeNote() {
  const { state } = useApp();
  const supported = !!state.backend?.capabilities.keepAwake;
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!supported) return;
    let active = true;
    api.settingsGet().then((settings) => { if (active) setEnabled(settings.keepAwakeDuringTransfers); })
      .catch((e: unknown) => console.error("Could not load the keep-awake setting.", e));
    return () => { active = false; };
  }, [supported]);
  if (!supported || !enabled) return null;
  return <p className="small muted">This computer stays awake while files move. Closing the lid still puts it to sleep; the transfer resumes when it wakes.</p>;
}

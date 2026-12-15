import { useEffect, useRef, useState } from "react";

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts up to `value` over a short duration; jumps straight there with reduced motion. */
export function useCountUp(value: number | undefined, duration = 650, delay = 0, instant = false) {
  const [shown, setShown] = useState(instant && value !== undefined ? value : 0);
  const from = useRef(instant && value !== undefined ? value : 0);
  useEffect(() => {
    if (value === undefined) return;
    if (reducedMotion() || (instant && from.current === value)) { setShown(value); from.current = value; return; }
    const start = performance.now() + delay;
    const origin = from.current;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(origin + (value - origin) * eased);
      if (t < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, delay, instant]);
  return shown;
}

export function Count({ value, format = (n) => Math.round(n).toLocaleString(), duration, delay, instant }: { value?: number; format?: (n: number) => string; duration?: number; delay?: number; instant?: boolean }) {
  const shown = useCountUp(value, duration, delay, instant);
  return <>{value === undefined ? "—" : format(shown)}</>;
}


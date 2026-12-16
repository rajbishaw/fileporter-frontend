import { fmt } from "../lib/format";
import { Count } from "./CountUp";

export function LifetimeBytes({ value, duration }: { value: number | null | undefined; duration?: number }) {
  if (value === null) return <>Unavailable</>;
  if (value === undefined) return <>—</>;
  return duration === undefined
    ? <>{fmt(value)}</>
    : <Count value={value} format={fmt} duration={duration} />;
}

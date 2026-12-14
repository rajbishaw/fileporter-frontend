import type { PingResponse } from "@bindings/PingResponse";

/** Backends before 0.7.0 omit `commands`, so their newer features stay hidden. */
export function hasCommand(ping: PingResponse | null | undefined, command: string): boolean {
  return !!ping?.commands?.includes(command);
}

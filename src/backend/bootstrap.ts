import { api } from "./api";

let startup: ReturnType<typeof loadBackend> | undefined;

async function loadBackend() {
  const [ping, capabilities, settings] = await Promise.all([
    api.appPing(),
    api.platformCapabilities(),
    api.settingsGet(),
  ]);
  console.info("app_ping", ping);
  if (ping.contractVersion !== "0.4.0") {
    console.warn(`Backend contract ${ping.contractVersion} differs from expected 0.4.0.`);
  }
  return { ping, capabilities, settings };
}

export function bootstrapBackend() {
  return startup ??= loadBackend();
}

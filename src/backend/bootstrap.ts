import { api } from "./api";

export const BACKEND_CONTRACT_VERSION = "0.7.0";

let startup: ReturnType<typeof loadBackend> | undefined;

async function loadBackend() {
  const [ping, capabilities, settings] = await Promise.all([
    api.appPing(),
    api.platformCapabilities(),
    api.settingsGet(),
  ]);
  console.info("app_ping", ping);
  if (ping.contractVersion !== BACKEND_CONTRACT_VERSION) {
    console.warn(`Backend contract ${ping.contractVersion} differs from expected ${BACKEND_CONTRACT_VERSION}.`);
  }
  return { ping, capabilities, settings };
}

export function bootstrapBackend() {
  return startup ??= loadBackend();
}

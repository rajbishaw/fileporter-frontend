import type { AppError } from "@bindings/AppError";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "./api";
import { toAppError } from "./call";
import { track } from "./events";

function waitForScan(operationId: string): Promise<ScanSummary> {
  return new Promise((resolve, reject) => {
    let stop = () => {};
    stop = track(operationId, (event) => {
      if (event.name === "scan://completed") {
        queueMicrotask(() => stop());
        resolve(event.payload.summary);
      } else if (event.name === "op://completed" && event.payload.status !== "completed") {
        queueMicrotask(() => stop());
        reject(event.payload.error ?? ({ code: "E_INTERNAL", message: `The scan was ${event.payload.status}.`, retryable: true } satisfies AppError));
      }
    });
  });
}

/** Scans a granted folder and resolves with its summary; joins a scan that is already running. */
export async function scanFolder(folderId: string, includeHidden = false): Promise<ScanSummary> {
  try {
    const { operationId } = await api.filesScan({ folderId, includeHidden });
    return await waitForScan(operationId);
  } catch (e) {
    const error = toAppError(e);
    const details = error.details;
    if (error.code === "E_INVALID_INPUT" && details && typeof details === "object" && !Array.isArray(details) && typeof details.operationId === "string") {
      return waitForScan(details.operationId);
    }
    throw error;
  }
}

/** Every scanned file's location, for finding existing subfolders. Stops after `maxPages` pages. */
export async function scanLocations(scanId: string, maxPages = 40): Promise<{ location: string[] }[]> {
  const files: { location: string[] }[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const result = await api.filesList({ scanId, limit: 500, ...(cursor ? { cursor } : {}) });
    files.push(...result.items.map((item) => ({ location: item.location })));
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return files;
}

import { invoke } from "@tauri-apps/api/core";
import type { AppError } from "@bindings/AppError";

export const isDesktop = () => "__TAURI_INTERNALS__" in window;

export function isAppError(error: unknown): error is AppError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    "message" in error &&
    typeof error.message === "string" &&
    "retryable" in error &&
    typeof error.retryable === "boolean"
  );
}

export function toAppError(error: unknown): AppError {
  return isAppError(error) ? error : { code: "E_INTERNAL", message: String(error), retryable: false };
}

export async function call<T>(command: string, req?: unknown): Promise<T> {
  try {
    return await invoke<T>(command, req === undefined ? {} : { req });
  } catch (error) {
    throw toAppError(error);
  }
}

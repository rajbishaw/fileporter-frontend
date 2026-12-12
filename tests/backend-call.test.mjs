import assert from "node:assert/strict";
import test from "node:test";
import { call } from "../src/backend/call.ts";

test("commands omit req when no request is provided", async () => {
  const calls = [];
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async (...args) => { calls.push(args); return "ok"; } } };
  assert.equal(await call("app_ping"), "ok");
  assert.deepEqual(calls[0].slice(0, 2), ["app_ping", {}]);
});

test("commands wrap the request under req", async () => {
  const calls = [];
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async (...args) => { calls.push(args); return null; } } };
  await call("files_scan", { folderId: "folder-id", includeHidden: false });
  assert.deepEqual(calls[0].slice(0, 2), ["files_scan", { req: { folderId: "folder-id", includeHidden: false } }]);
});

test("backend errors are preserved and IPC errors are normalized", async () => {
  const backendError = { code: "E_NOT_FOUND", message: "Not found", retryable: false };
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async () => { throw backendError; } } };
  await assert.rejects(call("files_reveal", { id: "missing" }), (error) => error === backendError);
  globalThis.window.__TAURI_INTERNALS__.invoke = async () => { throw new Error("IPC unavailable"); };
  await assert.rejects(call("app_ping"), (error) => error.code === "E_INTERNAL" && error.retryable === false);
});

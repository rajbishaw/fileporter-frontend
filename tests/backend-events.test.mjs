import assert from "node:assert/strict";
import test from "node:test";
import { onAppWideEvent, startEventRouter, track } from "../src/backend/events.ts";

test("event router replays early events and isolates tracked jobs", async () => {
  const callbacks = new Map();
  const listeners = new Map();
  let nextId = 0;
  globalThis.window = {
    setInterval,
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: (name) => listeners.delete(name) },
    __TAURI_INTERNALS__: {
      transformCallback: (callback) => {
        const id = ++nextId;
        callbacks.set(id, callback);
        return id;
      },
      invoke: async (command, args) => {
        if (command === "plugin:event|listen") {
          listeners.set(args.event, callbacks.get(args.handler));
          return args.handler;
        }
        if (command === "plugin:event|unlisten") return;
        throw new Error(`Unexpected command: ${command}`);
      },
    },
  };
  const stopRouter = await startEventRouter();
  const emit = (name, payload) => listeners.get(name)({ event: name, payload });
  emit("op://progress", { operationId: "first", completed: 1 });
  emit("op://completed", { operationId: "first", status: "completed" });
  emit("transfer://incoming", { transferId: "incoming" });

  const first = [];
  const other = [];
  const stopOther = track("other", (event) => other.push(event));
  const stopFirst = track("first", (event) => first.push(event.name));
  assert.deepEqual(first, ["op://progress", "op://completed"]);
  emit("op://progress", { operationId: "other", completed: 2 });
  assert.equal(first.length, 2);
  assert.equal(other.length, 1);

  const global = [];
  const stopGlobal = onAppWideEvent((event) => global.push(event.name));
  emit("transfer://conflict", { transferId: "incoming", itemId: "item-1" });
  assert.deepEqual(global, ["transfer://incoming", "transfer://conflict"]);

  stopFirst();
  const next = [];
  const stopNext = track("first", (event) => next.push(event));
  stopFirst();
  emit("op://progress", { operationId: "first", completed: 3 });
  assert.equal(next.length, 1, "an old cleanup must not remove a newer handler");
  stopNext();
  stopOther();
  stopGlobal();
  stopRouter();
  assert.equal(listeners.size, 0);
});

test("event router cleans up partial subscriptions and can retry startup", async () => {
  const callbacks = new Map();
  const listeners = new Map();
  let nextId = 0;
  let fail = true;
  globalThis.window = {
    setInterval,
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: (name) => listeners.delete(name) },
    __TAURI_INTERNALS__: {
      transformCallback: (callback) => {
        const id = ++nextId;
        callbacks.set(id, callback);
        return id;
      },
      invoke: async (command, args) => {
        if (command === "plugin:event|listen") {
          if (fail && args.event === "device://lost") throw new Error("listen failed");
          listeners.set(args.event, callbacks.get(args.handler));
          return args.handler;
        }
        if (command === "plugin:event|unlisten") return;
        throw new Error(`Unexpected command: ${command}`);
      },
    },
  };
  await assert.rejects(startEventRouter(), /listen failed/);
  assert.equal(listeners.size, 0);
  fail = false;
  const stop = await startEventRouter();
  assert.ok(listeners.has("device://lost"));
  stop();
  assert.equal(listeners.size, 0);
});

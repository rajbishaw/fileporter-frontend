import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("lifetime byte consumers show unavailable instead of treating null as zero", async () => {
  const previousWindow = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  const server = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  try {
    const [{ LifetimeBytes }, { LifetimeStats }, { ImpactSection }, { SavingsWidget }] = await Promise.all([
      server.ssrLoadModule("/src/components/LifetimeBytes.tsx"),
      server.ssrLoadModule("/src/components/LifetimeStats.tsx"),
      server.ssrLoadModule("/src/components/Impact.tsx"),
      server.ssrLoadModule("/src/components/SavingsWidget.tsx"),
    ]);
    const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
    const lifetime = { bytesFreed: null, duplicatesRemoved: 12, filesOrganised: 34 };

    assert.equal(render(LifetimeBytes, { value: null }), "Unavailable");
    assert.equal(render(LifetimeBytes, { value: 1_500_000 }), "1.5 MB");
    assert.match(render(LifetimeStats, { lifetime }), /Unavailable/);
    assert.doesNotMatch(render(LifetimeStats, { lifetime }), /0 B/);
    assert.match(render(ImpactSection, { lifetime }), /Unavailable/);
    assert.match(render(SavingsWidget, { lifetime, revision: 0 }), /Unavailable/);
  } finally {
    await server.close();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

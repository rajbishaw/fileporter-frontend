(() => {
  const x = new XMLHttpRequest(); x.open("GET", "/__fp-mock.js", false); x.send(); (0, eval)(x.responseText);
  const F = window.__FP_FIXTURES__;
  const names = [
    ["Educational Testimonials.pdf", "document", 4500000, 3, "user", "safe"],
    ["IMG_4021.HEIC", "image", 3100000, 2, "user", "safe"],
    ["Quarterly Report Final.docx", "document", 1800000, 3, "user", "review"],
    ["Holiday Video.mov", "video", 8200000, 2, "user", "safe"],
    ["Invoice 2026-11.pdf", "document", 1200000, 2, "user", "review"],
    ["Screenshot 2026-12-03 at 1.33.02 PM.png", "image", 2400000, 4, "user", "safe"],
    ["logo-final-v2-really-final-export-for-website-and-print.svg", "image", 1300000, 2, "user", "safe"],
    ["Song Draft.m4a", "audio", 2100000, 2, "user", "review"],
    ["backup.zip", "archive", 1500000, 2, "user", "safe"],
    ["notes.txt", "document", 12000, 3, "user", "safe"],
    ["favicon.ico", "image", 4000, 2, "user", "safe"],
    ["index.js", "code", 2400000, 2, "project", "keep"],
    ["react.production.min.js", "code", 1100000, 3, "dependency", "keep"],
    ["Kept Contract.pdf", "document", 2000000, 2, "user", "safe", true],
  ];
  const groups = names.map(([name, kind, size, n, context, confidence, kept], g) => {
    const files = Array.from({ length: n }, (_, i) => {
      const nm = i === 0 ? name : name.replace(/(\.[^.]+)$/, ` (${i})$1`);
      const dir = ["Downloads", "Desktop", "Documents/Archive/2026", "Downloads/Old"][i % 4];
      return { id: `g${g}-f${i}`, name: nm, path: `/Users/alex/${dir}/${nm}`, location: dir.split("/"), extension: name.split(".").pop(),
        sizeBytes: size, modifiedAt: new Date(Date.UTC(2026, 10, 1 + i * 6 + g)).toISOString(), fileKind: kind, isPlaceholder: false, isSymlink: false };
    });
    return { groupId: `dup-${g}`, contentHash: `${(g + 1).toString(16).padStart(4, "0")}9f2c4e1ab07d3c58e6b2d40f8a1c9e7b5d3f2a1c0e9b8d7f6a5c4b3a2e1d0f9c`.slice(0, 64), sizeBytes: size, files,
      suggestedKeepId: files[0].id, recoverableBytes: size * (n - 1), fileCount: n, context, confidence,
      reason: `“${files[1].name}” is a copy of “${files[0].name}”`, preselect: confidence === "safe", kept: !!kept };
  });
  window.__DUP_CALLS__ = [];
  const inner = window.__TAURI_INTERNALS__.invoke;
  window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
    if (cmd.startsWith("duplicates") || cmd.startsWith("folder_dup") || cmd.startsWith("regenerable")) window.__DUP_CALLS__.push([cmd, args?.req]);
    if (cmd === "duplicates_keep_group" || cmd === "duplicates_unkeep_group") { const g = groups.find((x) => x.groupId === args.req.groupId); g.kept = cmd === "duplicates_keep_group"; return null; }
    if (cmd === "duplicates_list") {
      const r = args.req; const contexts = r.contexts ?? ["user"]; const min = r.minSizeBytes ?? 1000000;
      const visible = groups.filter((g) => contexts.includes(g.context) && g.sizeBytes >= min && (r.includeKept || !g.kept)).map((g) => {
        const sorted = [...g.files].sort((a, b) => a.modifiedAt.localeCompare(b.modifiedAt));
        const keep = r.keepPolicy === "newest" ? sorted[sorted.length - 1] : r.keepPolicy === "shortestPath" ? [...g.files].sort((a, b) => a.path.length - b.path.length)[0]
          : r.keepPolicy === "inFolder" && r.keepFolderPath ? (g.files.find((f) => f.path.includes(r.keepFolderPath)) ?? sorted[0]) : sorted[0];
        return { ...g, suggestedKeepId: keep.id };
      });
      const cc = ["user", "project", "dependency"].map((c) => { const gs = groups.filter((g) => g.context === c); return { context: c, groupCount: c === "dependency" ? 2347 : c === "project" ? 11 : gs.length, fileCount: gs.reduce((t, g) => t + g.fileCount, 0), recoverableBytes: gs.reduce((t, g) => t + g.recoverableBytes, 0) }; });
      return { items: visible, groupCount: visible.length, fileCount: visible.reduce((t, g) => t + g.fileCount, 0), recoverableBytes: visible.reduce((t, g) => t + g.recoverableBytes, 0), checked: true,
        contextCounts: cc, keptGroupCount: groups.filter((g) => g.kept).length, smallGroupCount: r.minSizeBytes === 0 ? 0 : groups.filter((g) => g.sizeBytes < 1000000 && contexts.includes(g.context)).length + 1 };
    }
    if (cmd === "duplicates_preview") {
      const all = groups.flatMap((g) => g.files); const files = args.req.fileIds.map((id) => all.find((f) => f.id === id));
      return { planId: "plan-dup-" + Date.now(), kind: "duplicates", title: `${args.req.action === "trash" ? "Move" : "Move"} ${files.length} duplicates ${args.req.action === "trash" ? "to Trash" : "to a review folder"}`,
        actions: files.map((f, i) => ({ actionId: "a" + i, action: args.req.action === "trash" ? "trash" : "move", fileId: f.id, name: f.name, from: f.path, ...(args.req.action === "trash" ? {} : { to: "/Users/alex/Downloads/FilePorter Duplicates/" + f.name }), sizeBytes: f.sizeBytes })),
        actionCount: files.length, conflictCount: 0, totalBytes: files.reduce((t, f) => t + f.sizeBytes, 0), needsReplaceConfirmation: false, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1800000).toISOString() };
    }
    return inner(cmd, args);
  };
})();

import { Fragment } from "react";
import { FutureChip } from "../components/ui";
import { CATS, ICON, SEED } from "../data/mock";
import { dupGroups, fileManager, fmt, sum } from "../lib/format";
import { useApp } from "../state/AppContext";
import type { PageDef } from "../types";

function FutureBanner({ text }: { text: string }) {
  return (
    <div className="banner future">
      <FutureChip />{" "}
      <div>
        <b>Future release.</b> {text} This screen is a design prototype and is not wired to the backend yet.
      </div>
    </div>
  );
}

/* ---------- Storage Analytics ---------- */
function Storage() {
  const { state, go, pathOf } = useApp();
  const fs = state.files.length ? state.files : SEED;
  const tot = sum(fs);
  const by = CATS.map((c) => ({ ...c, s: sum(fs.filter((x) => x.t === c.k)) }))
    .filter((c) => c.s > 0)
    .sort((a, b) => b.s - a.s);
  const dup = dupGroups(state.files).reduce((a, g) => a + g[0].size * (g.length - 1), 0);

  return (
    <>
      <FutureBanner text="Storage analytics." />
      <div className="grid g3 mb-3.5">
        <div className="card">
          <div className="muted small">Total scanned</div>
          <div className="text-[24px] font-bold">{fmt(tot)}</div>
        </div>
        <div className="card">
          <div className="muted small">Recoverable from duplicates</div>
          <div className="text-[24px] font-bold">{fmt(dup || 137e6)}</div>
          <button className="btn sm ghost" onClick={() => go("duplicates")}>
            Review →
          </button>
        </div>
        <div className="card">
          <div className="muted small">Files</div>
          <div className="text-[24px] font-bold">{fs.length}</div>
        </div>
      </div>
      <div className="card">
        <b>By type</b>
        <div className="hbar mt-3">
          {by.map((c) => (
            <i key={c.k} style={{ width: `${(c.s / tot) * 100}%`, background: c.c }} title={`${c.n}: ${fmt(c.s)}`}></i>
          ))}
        </div>
        <div className="legend">
          {by.map((c) => (
            <span key={c.k}>
              <i style={{ background: c.c }}></i>
              {c.n} {fmt(c.s)}
            </span>
          ))}
        </div>
      </div>
      <div className="card mt-3.5 p-0">
        <div className="py-3 px-3.5">
          <b>Largest files</b>
        </div>
        <table>
          <tbody>
            {[...fs]
              .sort((a, b) => b.size - a.size)
              .slice(0, 5)
              .map((x) => (
                <tr key={x.id}>
                  <td>
                    {ICON[x.t]} {x.name}
                  </td>
                  <td className="path">{pathOf(x.dir, "")}</td>
                  <td className="text-right">{fmt(x.size)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export const storagePage: PageDef = {
  title: "Storage Analytics",
  sub: "See what is using space and where.",
  future: true,
  spec: {
    purpose: "Future storage dashboard built on scan metadata.",
    avail: [
      "Total scanned size and breakdown by type",
      "Largest folders and largest files",
      "Space recoverable from duplicates",
      "Shortcuts into Duplicates and Categories",
    ],
    flow: null,
    cmds: ["storage_summary(scanId) (to be agreed)"],
    states: ["No scan", "Summary"],
  },
  Body: Storage,
};

/* ---------- AI Suggestions ---------- */
const SUGGESTIONS: [string, string, string, string[]][] = [
  ["🧾", "Create “Finance › 2026”", "3 invoices and a tax return mention amounts, dates and GST numbers.", ["Invoice_March_2026.pdf", "Tax_Return_2025.pdf", "…"]],
  ["📸", "Create “Photos › Nov 2026 phone import”", "14 HEIC photos taken on the same days from one phone.", ["IMG_4412.HEIC", "IMG_4413.HEIC", "…"]],
  ["🎤", "Create “Meetings”", "Recordings and notes with matching dates and titles.", ["standup-recording.mov", "meeting-notes.txt"]],
];

function AiSuggestions() {
  const { toast } = useApp();
  return (
    <>
      <FutureBanner text="AI-assisted classification and folder suggestions." />
      <div className="grid g3">
        {SUGGESTIONS.map(([icon, title, reason, files]) => (
          <div className="card" key={title}>
            <div className="text-[24px]">{icon}</div>
            <b>{title}</b>
            <p className="small muted">{reason}</p>
            <div className="small path">
              {files.map((f, i) => (
                <Fragment key={i}>
                  {i > 0 && <br />}
                  {f}
                </Fragment>
              ))}
            </div>
            <div className="row mt-3">
              <button className="btn sm pri" onClick={() => toast("In P1 this opens the normal preview → apply → undo flow.")}>
                Preview
              </button>
              <button className="btn sm">Dismiss</button>
            </div>
          </div>
        ))}
      </div>
      <h3 className="mt-[22px] mb-2">
        Similar files <FutureChip />
      </h3>
      <div className="card p-0">
        <table>
          <tbody>
            <tr>
              <th>File</th>
              <th>Looks similar to</th>
              <th>Similarity</th>
            </tr>
            <tr>
              <td>🖼️ IMG_4413.HEIC</td>
              <td>IMG_4412.HEIC</td>
              <td>
                <span className="chip warn">94% – burst shot</span>
              </td>
            </tr>
            <tr>
              <td>📄 Q3 Board Deck - v2.pptx</td>
              <td>Q3 Board Deck.pptx</td>
              <td>
                <span className="chip warn">88% – 3 slides changed</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}

export const aiPage: PageDef = {
  title: "AI Suggestions",
  sub: "FilePorter suggests folders and groupings. You approve each one.",
  future: true,
  spec: {
    purpose:
      "Future AI-assisted classification, folder suggestions and similar-file detection. Suggestions never apply automatically.",
    avail: [
      "Suggested folders with reason and file list",
      "Similar (not identical) files, e.g. edited copies",
      "Accept → goes through the normal preview/apply/undo flow",
      "Dismiss / “don’t suggest this again”",
    ],
    flow: ["Suggestions", "Review", "Preview", "Apply", "Undo"],
    cmds: ["suggestions_list() (to be agreed)", "similar_find() (to be agreed)"],
    states: ["Analysing", "Suggestions", "None"],
  },
  Body: AiSuggestions,
};

/* ---------- Document Search ---------- */
const RESULTS: [string, string, string, string][] = [
  ["Q3 Board Deck.pptx", "Slide 4", "Total ", " grew 18% quarter on quarter, led by…"],
  ["Invoice_March_2026.pdf", "Page 1", "…recognised as ", " on delivery of services…"],
  ["Tax_Return_2025.pdf", "Page 3", "Gross ", " from business or profession…"],
];

function DocSearch() {
  const { state, update } = useApp();
  return (
    <>
      <FutureBanner text="PDF and PPT text extraction." />
      <div className="row mb-3.5">
        <input
          type="search"
          defaultValue={state.docQuery || "revenue"}
          className="w-[380px]"
          onChange={(e) =>
            update((s) => {
              s.docQuery = e.target.value;
            })
          }
          placeholder="Search inside documents…"
        />
        <select>
          <option>All documents</option>
          <option>PDF</option>
          <option>PowerPoint</option>
        </select>
        <span className="small muted">
          Indexed 212 of 240 documents <span className="spin"></span>
        </span>
      </div>
      {RESULTS.map(([file, where, before, after]) => (
        <div className="card mb-2.5" key={file}>
          <div className="row">
            <b>📄 {file}</b>
            <span className="chip mute">{where}</span>
            <span className="flex-1"></span>
            <button className="btn sm">Open</button>
            <button className="btn sm">Show in {fileManager(state.plat)}</button>
          </div>
          <p className="small mt-2 mb-0">
            {before}
            <span className="hl">revenue</span>
            {after}
          </p>
        </div>
      ))}
    </>
  );
}

export const searchPage: PageDef = {
  title: "Document Search",
  sub: "Search the text inside PDFs and presentations, not just file names.",
  future: true,
  spec: {
    purpose: "Future PDF/PPT text extraction and in-document search. ",
    avail: [
      "Search box with results showing matching snippet",
      "Filter by file type and folder",
      "Open file / show in folder",
      "Indexing progress and “not yet indexed” notice",
    ],
    flow: ["Type query", "Results with snippets", "Open / reveal"],
    cmds: ["docs_index_status()", "docs_search(query) (to be agreed)"],
    states: ["Indexing", "Results", "No results"],
  },
  Body: DocSearch,
};

/* ---------- QR Pairing ---------- */
// Deterministic fake QR: three finder patterns plus pseudo-random modules.
const QR_CELLS = (() => {
  const cells: string[] = [];
  let seed = 7;
  for (let i = 0; i < 625; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    const r = Math.floor(i / 25);
    const c = i % 25;
    const fin = (r < 7 && c < 7) || (r < 7 && c > 17) || (r > 17 && c < 7);
    const ring =
      fin &&
      (r % 18 === 0 || r % 18 === 6 || c % 18 === 0 || c % 18 === 6 || (r % 18 >= 2 && r % 18 <= 4 && c % 18 >= 2 && c % 18 <= 4));
    cells.push(fin ? (ring ? "#111" : "#fff") : seed / 233280 > 0.52 ? "#111" : "#fff");
  }
  return cells;
})();

function QrPairing() {
  return (
    <>
      <FutureBanner text="QR pairing." />
      <div className="card row gap-[30px] items-start">
        <div className="qr">
          {QR_CELLS.map((bg, i) => (
            <i key={i} style={{ background: bg }}></i>
          ))}
        </div>
        <div className="flex-1">
          <h3 className="mt-0">Scan with FilePorter on the other computer</h3>
          <ol className="small">
            <li>Open FilePorter on the other computer</li>
            <li>Go to Nearby Devices › Pair with QR</li>
            <li>Point its camera at this code</li>
            <li>Approve on both sides</li>
          </ol>
          <p className="small muted">
            Code expires in <b>4:32</b>. Can’t scan? Enter <span className="kbd">FLOW-482-913</span> instead.
          </p>
          <button className="btn sm">Refresh code</button>
        </div>
      </div>
    </>
  );
}

export const qrPage: PageDef = {
  title: "QR Pairing",
  sub: "Pair by scanning a code – handy when automatic discovery is blocked.",
  future: true,
  spec: {
    purpose: "Future alternative pairing method.",
    avail: [
      "QR code containing a one-time pairing token",
      "Expiry countdown and refresh",
      "Manual code fallback",
      "Same approve/trust result as normal pairing",
    ],
    flow: ["Show QR", "Other device scans", "Approve", "Trusted"],
    cmds: ["pair_qr_create() → token, expiresAt (to be agreed)"],
    states: ["Code shown", "Expired", "Paired"],
  },
  Body: QrPairing,
};

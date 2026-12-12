import { EmptyBox, Kbd, StateSwitch } from "../components/ui";
import { CATS, ICON, catName } from "../data/mock";
import { dupGroups, fmt, modKey, sum } from "../lib/format";
import { useApp, type SortKey } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { FileType, PageDef } from "../types";

function Scan() {
  const { state, update, go, setPreviewState, pathOf } = useApp();
  const { pickFolder, startScan, cancelScan } = useActions();
  const { plat, scan, files, filter, q, sort } = state;
  const st = state.states.scan || scan.state;
  const mac = plat === "mac";

  const retry = () => {
    setPreviewState("scan", "live");
    startScan();
  };

  if (st === "empty")
    return (
      <EmptyBox
        icon="📂"
        title="This folder is empty"
        text="No files were found in Downloads › Archive. Choose another folder or check that hidden files are not what you need."
      >
        <button className="btn pri" onClick={pickFolder}>
          Choose another folder
        </button>
      </EmptyBox>
    );

  if (st === "error")
    return (
      <>
        <div className="banner err">
          ⚠️{" "}
          <div>
            <b>FilePorter can’t read “Downloads”.</b>
            <br />
            {mac
              ? "macOS has not given FilePorter access to this folder. Open System Settings › Privacy & Security › Files and Folders and turn on Downloads for FilePorter."
              : "Windows Controlled Folder Access blocked FilePorter. Allow FilePorter in Windows Security › Ransomware protection, then try again."}
            <div className="row mt-2">
              <button className="btn sm">{mac ? "Open System Settings" : "Open Windows Security"}</button>
              <button className="btn sm" onClick={retry}>
                Try again
              </button>
            </div>
            <div className="small mt-1.5 opacity-80">Error code E_PERMISSION_DENIED · retryable</div>
          </div>
        </div>
        <EmptyBox icon="🔒" title="No access yet" />
      </>
    );

  if (st === "cancelled")
    return (
      <div className="banner warn">
        ⏹{" "}
        <div>
          <b>Scan cancelled.</b> 1,204 of 3,880 files were scanned before you stopped. Partial results are not shown so
          nothing looks complete when it isn’t.
          <div className="row mt-2">
            <button className="btn sm pri" onClick={retry}>
              Scan again
            </button>
            <button
              className="btn sm"
              onClick={() => {
                setPreviewState("scan", "live");
                pickFolder();
              }}
            >
              Choose different folder
            </button>
          </div>
        </div>
      </div>
    );

  if (st === "idle")
    return (
      <EmptyBox
        icon="🔍"
        title="Scan a folder to get started"
        text="FilePorter only looks inside folders you choose. You can add more folders later."
      >
        <button className="btn pri" data-focus onClick={pickFolder}>
          Choose folder…
        </button>
        <div className="small muted mt-2.5">
          Shortcut <Kbd>{modKey(plat)}</Kbd> + <Kbd>O</Kbd>
        </div>
      </EmptyBox>
    );

  if (st === "scanning") {
    const n = Math.round(scan.pct * 38.8);
    return (
      <div className="card max-w-[620px] my-[30px] mx-auto">
        <div className="row">
          <span className="spin"></span>
          <b>Scanning {scan.folder}…</b>
          <span className="sp flex-1"></span>
          <span className="muted small">{n.toLocaleString()} of 3,880 files</span>
        </div>
        <div className="bar my-3" role="progressbar" aria-valuenow={Math.round(scan.pct)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${scan.pct}%` }}></i>
        </div>
        <div className="row">
          <span className="muted small path">
            {pathOf(["Downloads", "Phone import"], "IMG_44" + (10 + Math.floor(scan.pct / 5)) + ".HEIC")}
          </span>
          <span className="flex-1"></span>
          <button className="btn sm" onClick={cancelScan}>
            Cancel scan
          </button>
        </div>
        <p className="small muted">Reading names, sizes, dates and checksums. Files are not opened for editing.</p>
      </div>
    );
  }

  const list = files
    .filter((x) => (filter === "all" || x.t === filter) && x.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a[sort.k] > b[sort.k] ? 1 : a[sort.k] < b[sort.k] ? -1 : 0) * sort.d);
  const arrow = (k: SortKey) => (sort.k === k ? (sort.d > 0 ? " ▲" : " ▼") : "");
  const sortBy = (k: SortKey) =>
    update((s) => {
      s.sort = { k, d: s.sort.k === k ? (-s.sort.d as 1 | -1) : 1 };
    });
  const sortTh = (k: SortKey, label: string) => (
    <th className="sort" onClick={() => sortBy(k)}>
      {label}
      {arrow(k)}
    </th>
  );

  return (
    <>
      <div className="banner ok">
        ✅{" "}
        <div>
          Scan of <b>{scan.folder}</b> complete · {files.length} files · {fmt(sum(files))} · {dupGroups(files).length} duplicate
          groups found{" "}
          <button className="btn sm ghost" onClick={() => go("duplicates")}>
            Review →
          </button>
        </div>
      </div>
      <div className="row mb-3">
        <input
          type="search"
          placeholder="Search by name…"
          value={q}
          onChange={(e) =>
            update((s) => {
              s.q = e.target.value;
            })
          }
          className="w-[260px]"
          aria-label="Search files"
        />
        <select
          value={filter}
          onChange={(e) =>
            update((s) => {
              s.filter = e.target.value as FileType | "all";
            })
          }
          aria-label="Filter by type"
        >
          <option value="all">All types</option>
          {CATS.map((c) => (
            <option key={c.k} value={c.k}>
              {c.n}
            </option>
          ))}
        </select>
        <span className="flex-1"></span>
        <span className="muted small">{list.length} shown</span>
        <button className="btn sm" onClick={pickFolder}>
          Scan another folder
        </button>
      </div>
      <div className="card p-0 overflow-auto">
        <table>
          <thead>
            <tr>
              {sortTh("name", "Name")}
              {sortTh("t", "Type")}
              {sortTh("size", "Size")}
              {sortTh("mod", "Modified")}
              <th>Location</th>
            </tr>
          </thead>
          <tbody>
            {list.length ? (
              list.map((x) => (
                <tr key={x.id}>
                  <td>
                    {ICON[x.t]} {x.name}
                  </td>
                  <td>
                    <span className="chip mute">{catName(x.t)}</span>
                  </td>
                  <td>{fmt(x.size)}</td>
                  <td>{x.mod}</td>
                  <td className="path">{pathOf(x.dir, "")}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="empty">
                  No files match “{q}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export const scanPage: PageDef = {
  title: "Scan & Organize",
  sub: "Choose a folder to scan. FilePorter reads metadata only and never changes files during a scan.",
  spec: {
    purpose:
      "Entry point for organisation. The user grants access to one folder, the backend scans it and streams progress, then the file browser shows results.",
    avail: [
      "Folder picker (native dialog)",
      "OS permission prompt (macOS Files & Folders / Windows controlled folder access)",
      "Live scan progress with cancel",
      "File table: name, type, size, modified, location",
      "Search box, type filter, column sort",
      "Empty, error and cancelled states",
    ],
    flow: ["Folder selection", "Permission", "Scanning / progress", "Results", "Empty / error / cancelled"],
    cmds: [
      "files_scan(folder) → operationId",
      "event scan://progress {operationId, scanned, total}",
      "event scan://completed",
      "files_cancel(operationId)",
      "E_PERMISSION_DENIED, E_PATH_NOT_FOUND",
    ],
    states: ["Idle", "Permission needed", "Scanning", "Results", "Empty folder", "Error", "Cancelled"],
  },
  Head: () => (
    <StateSwitch
      page="scan"
      options={[
        ["empty", "Empty"],
        ["error", "Error"],
        ["cancelled", "Cancelled"],
      ]}
    />
  ),
  Body: Scan,
};

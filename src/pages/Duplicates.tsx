import { EmptyBox, NeedScan, StateSwitch } from "../components/ui";
import { FileListView } from "../components/FileListView";
import { FileViewSelector, useFileViewSize } from "../components/FileVisuals";
import { ICON } from "../data/mock";
import { PROTOTYPE_FILE_KINDS } from "../lib/categoryFiles";
import { binName, dupGroups, fmt, isDupSelected, sum } from "../lib/format";
import { useApp } from "../state/AppContext";
import { selectedDuplicates, useActions } from "../state/useActions";
import type { PageDef } from "../types";

function Duplicates() {
  const { state, update, go, pathOf } = useApp();
  const [viewSize, setViewSize] = useFileViewSize();
  const { dupConfirm, selectSuggestedDuplicates } = useActions();
  const { files, dupSel, plat } = state;
  const forced = state.states.duplicates;

  if (!files.length) return <NeedScan />;
  if (forced === "none") return <EmptyBox icon="🎉" title="No duplicates found" text="Every file in Downloads is unique." />;

  const gs = dupGroups(files);
  if (!gs.length)
    return (
      <EmptyBox icon="🎉" title="No duplicates left" text="You removed every exact duplicate. Check History to undo.">
        <button className="btn" onClick={() => go("history")}>
          Open History
        </button>
      </EmptyBox>
    );

  const selN = selectedDuplicates(files, dupSel);

  return (
    <>
      {forced === "partial" && (
        <div className="banner warn">
          ⚠️{" "}
          <div>
            <b>12 of 14 duplicates moved to Trash.</b> 2 were skipped because another app is using them (E_FILE_IN_USE). Close
            Photos and <button className="btn sm">Retry 2 files</button>{" "}
            <button className="btn sm ghost" onClick={() => go("history")}>
              See details
            </button>
          </div>
        </div>
      )}
      <div className="card row mb-3.5 sticky -top-5 z-[2]">
        <b>{gs.length} groups</b>
        <span className="muted">{`· ${selN.length} copies selected · frees ${fmt(sum(selN))}`}</span>
        <span className="flex-1"></span>
        <button className="btn sm" onClick={() => selectSuggestedDuplicates(true)}>
          Select suggested
        </button>
        <button className="btn sm" onClick={() => selectSuggestedDuplicates(false)}>
          Clear
        </button>
        <button className="btn" disabled={!selN.length} onClick={() => dupConfirm("folder")}>
          Move to review folder…
        </button>
        <button className="btn pri" disabled={!selN.length} onClick={() => dupConfirm("trash")}>
          {`Move ${selN.length} to ${binName(plat)}…`}
        </button>
      </div>
      <FileViewSelector size={viewSize} onChange={setViewSize} />
      {gs.map((g) => {
        const kept = g.filter((x, i) => !isDupSelected(dupSel, x.id, i)).length;
        return (
          <div className="dupg" key={g[0].hash}>
            <div className="hd">
              {ICON[g[0].t]} <b>{g[0].name}</b>
              <span className="muted small">
                {g.length} copies · {fmt(g[0].size)} each · checksum {g[0].hash}…
              </span>
              <span className="flex-1"></span>
              {kept === 0 ? (
                <span className="chip err">At least one copy must be kept</span>
              ) : (
                <span className="chip ok">Keeping {kept}</span>
              )}
            </div>
            <FileListView selector={false} revision="prototype" items={g.map((x, i) => ({
              file: { id: String(x.id), name: x.name, kind: PROTOTYPE_FILE_KINDS[x.t], size: x.size, path: pathOf(x.dir, ""), modifiedAt: x.mod },
              selected: isDupSelected(dupSel, x.id, i),
              onSelect: (checked) => update((s) => { s.dupSel[x.id] = checked; }),
              description: i === 0 ? <span className="chip info">oldest – suggested keep</span> : undefined,
            }))} />
          </div>
        );
      })}
    </>
  );
}

export const duplicatesPage: PageDef = {
  title: "Duplicates",
  sub: "Find copies that waste space: duplicate files, rebuildable project folders and duplicate folders. Nothing is removed until you confirm, and you can undo it.",
  spec: {
    purpose: "Review exact duplicate groups and safely remove extra copies. One copy in each group is always kept.",
    avail: [
      "Duplicate groups with checksum, size and recoverable space",
      "Per-file checkbox; the oldest/“original” copy is pre-kept",
      "Bulk: select all suggested copies",
      "Action: move to Trash/Recycle Bin or move to a review folder",
      "Confirm dialog → progress → completion toast with Undo",
      "Partial success (file in use) state",
    ],
    flow: ["Duplicate groups", "Select items", "Confirm action", "Operation progress", "Completion / undo"],
    cmds: [
      "duplicates_find(scanId) → DuplicateGroup[]",
      "operation_preview / operation_apply",
      "event op://progress",
      "operation_undo",
      "E_FILE_IN_USE (partial)",
    ],
    states: ["No duplicates", "Groups", "Confirming", "Running", "Completed", "Partial success"],
  },
  Head: () => (
    <StateSwitch
      page="duplicates"
      options={[
        ["none", "No duplicates"],
        ["partial", "Partial success"],
      ]}
    />
  ),
  Body: Duplicates,
};

import { NeedScan } from "../components/ui";
import { CATS, ICON, catName } from "../data/mock";
import { cx } from "../lib/cx";
import { fmt, sum } from "../lib/format";
import { useApp } from "../state/AppContext";
import type { PageDef } from "../types";

function Categories() {
  const { state, update, openModal, pathOf } = useApp();
  const { files, scan, selCat } = state;
  if (!files.length) return <NeedScan />;

  return (
    <>
      <div className="row mb-3.5">
        <span className="muted small">
          Based on the last scan of <b>{scan.folder}</b>
        </span>
        <span className="flex-1"></span>
        <button className="btn pri" onClick={() => openModal({ type: "categoryPreview" })}>
          Organize by category…
        </button>
      </div>
      <div className="grid g4">
        {CATS.map((c) => {
          const fs = files.filter((x) => x.t === c.k);
          return (
            <div
              key={c.k}
              className={cx("card catc", selCat === c.k && "sel")}
              tabIndex={0}
              onClick={() =>
                update((s) => {
                  s.selCat = c.k;
                })
              }
            >
              <div className="row">
                <span className="text-[22px]">{ICON[c.k]}</span>
                <b>{c.n}</b>
              </div>
              <div className="n mt-1.5">{fs.length}</div>
              <div className="muted small">
                {fmt(sum(fs))} · {c.ext}
              </div>
            </div>
          );
        })}
      </div>
      {selCat ? (
        <>
          <h3 className="mt-[22px] mb-2">{catName(selCat)}</h3>
          <div className="card p-0">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Size</th>
                  <th>Current location</th>
                  <th>Would move to</th>
                </tr>
              </thead>
              <tbody>
                {files
                  .filter((x) => x.t === selCat)
                  .map((x) => (
                    <tr key={x.id}>
                      <td>
                        {ICON[x.t]} {x.name}
                      </td>
                      <td>{fmt(x.size)}</td>
                      <td className="path">{pathOf(x.dir, "")}</td>
                      <td className="path">{pathOf([scan.folder!, catName(selCat)], "")}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="muted small mt-4">Select a category to see its files.</p>
      )}
    </>
  );
}

export const categoriesPage: PageDef = {
  title: "Categories",
  sub: "Files grouped automatically by type. Organize a whole folder by category with one reviewed step.",
  spec: {
    purpose:
      "Smart categorization by file type. Shows counts and sizes per category and lets the user move files into category folders after a preview.",
    avail: [
      "Category cards with file count and total size",
      "Click a card to list its files",
      "“Organize by category” → preview of every move → confirm → progress → done with Undo",
      "Collision handling if a destination file already exists",
    ],
    flow: ["Pick category view", "Preview moves", "Confirm", "Apply / progress", "Done + Undo (History)"],
    cmds: [
      "categorize_preview(folder) → PlannedOperation[]",
      "operation_apply(planId) → operationId",
      "event op://progress",
      "operation_undo(operationId)",
    ],
    states: ["No scan yet", "Categories", "Preview", "Applying", "Completed", "Partial success"],
  },
  Body: Categories,
};

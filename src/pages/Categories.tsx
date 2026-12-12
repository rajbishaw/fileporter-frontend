import type { FileKind } from "@bindings/FileKind";
import { CategoryBrowser } from "../components/CategoryBrowser";
import { SuggestionsLauncher, SuggestionsPopup } from "../components/Suggestions";
import { NeedScan } from "../components/ui";
import { CATS } from "../data/mock";
import { CategoryPreviewDialog } from "../dialogs/OperationDialogs";
import { sum } from "../lib/format";
import { useApp } from "../state/AppContext";
import type { FileType, PageDef } from "../types";
import { useState } from "react";

const KINDS: Record<FileType, FileKind> = {
  doc: "document", img: "image", vid: "video", aud: "audio", zip: "archive", code: "code", other: "other",
};

function Categories() {
  const { state, update, pathOf } = useApp();
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const { files, scan, selCat } = state;
  if (!files.length) return <NeedScan />;
  const categories = CATS.map((category) => {
    const items = files.filter((file) => file.t === category.k);
    return { kind: KINDS[category.k], fileCount: items.length, totalBytes: sum(items) };
  });

  return (
    <>
      <div className="category-toolbar category-toolbar-prototype">
        <span className="category-scan">
          Based on the last scan of <b>{scan.folder}</b>
        </span>
        <span className="flex-1"></span>
        <button className="btn pri" onClick={() => setSuggestionsOpen(true)}>
          Organize by category…
        </button>
      </div>
      <CategoryBrowser
        categories={categories}
        kind={selCat ? KINDS[selCat] : null}
        onKindChange={(kind) => update((s) => {
          s.selCat = kind ? CATS.find((category) => KINDS[category.k] === kind)?.k ?? null : null;
        })}
        files={files.filter((file) => file.t === selCat).map((file) => ({
          id: String(file.id), name: file.name, kind: KINDS[file.t], size: file.size,
          path: pathOf(file.dir, file.name), modifiedAt: file.mod,
        }))}
        loading={false}
        desktop={false}
        managerLabel=""
        revision="prototype"
      />
      <SuggestionsLauncher count={files.length} onOpen={() => setSuggestionsOpen(true)} />
      {suggestionsOpen && <SuggestionsPopup onClose={() => setSuggestionsOpen(false)}>
        <CategoryPreviewDialog onClose={() => setSuggestionsOpen(false)} />
      </SuggestionsPopup>}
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
      "Open a category to browse file cards and details",
      "FilePotter Suggestions → select moves → confirm → progress → done with Undo",
      "Collision handling if a destination file already exists",
    ],
    flow: ["Pick category view", "Preview moves", "Confirm", "Apply / progress", "Done + Undo (History)"],
    cmds: [
      "categorize_preview(folder) → PlannedOperation[]",
      "operation_apply_selected(planId, actionIds) → operationId",
      "event op://progress",
      "operation_undo(operationId)",
    ],
    states: ["No scan yet", "Categories", "Preview", "Applying", "Completed", "Partial success"],
  },
  Body: Categories,
};

import { useState } from "react";
import { cx } from "../lib/cx";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";

const FOLDERS = ["Downloads", "Desktop", "Documents", "Pictures"];

/** Stands in for the native folder picker (Tauri dialog plugin once the backend exists). */
export function PickFolderDialog() {
  const { state, openModal, closeModal, pathOf } = useApp();
  const [sel, setSel] = useState("Downloads");
  const mac = state.plat === "mac";

  return (
    <>
      <div className="mh">
        <h2>{mac ? "Choose a folder" : "Select Folder"}</h2>
      </div>
      <div className="mb">
        <p className="small">This stands in for the native {mac ? "macOS Finder" : "Windows Explorer"} dialog.</p>
        {FOLDERS.map((x) => (
          <div key={x} className={cx("optc", sel === x && "sel")} onClick={() => setSel(x)}>
            📁{" "}
            <div>
              <b>{x}</b>
              <div className="path">{pathOf([x], "")}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mf">
        <button className="btn" onClick={closeModal}>
          Cancel
        </button>
        <button className="btn pri" data-focus onClick={() => openModal({ type: "permission", folder: sel })}>
          Choose
        </button>
      </div>
    </>
  );
}

export function PermissionDialog({ folder }: { folder: string }) {
  const { state, closeModal, setPreviewState } = useApp();
  const { startScan } = useActions();

  return (
    <>
      <div className="mh">
        <div className="text-[28px]">🔐</div>
        <div>
          <h2>Allow FilePorter to access “{folder}”?</h2>
        </div>
      </div>
      <div className="mb">
        {state.plat === "mac"
          ? "macOS will ask you to confirm. FilePorter can then read file names, sizes and dates in this folder. It cannot change anything until you approve an action."
          : "FilePorter will read file names, sizes and dates in this folder. If Windows Controlled Folder Access is on, you may need to allow FilePorter."}
      </div>
      <div className="mf">
        <button
          className="btn"
          onClick={() => {
            closeModal();
            setPreviewState("scan", "error");
          }}
        >
          Don’t Allow
        </button>
        <button
          className="btn pri"
          data-focus
          onClick={() => {
            closeModal();
            startScan(folder);
          }}
        >
          Allow
        </button>
      </div>
    </>
  );
}

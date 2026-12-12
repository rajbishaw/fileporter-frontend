import { useEffect, useRef } from "react";
import { PairDialog, ForgetDeviceDialog, IncomingPairDialog } from "../dialogs/DeviceDialogs";
import { DuplicatesConfirmDialog, KeepOneCopyDialog } from "../dialogs/DuplicateDialogs";
import { CategoryPreviewDialog, ConfirmReplaceDialog, OperationDialog, UndoDialog } from "../dialogs/OperationDialogs";
import { RuleEditDialog, RuleNoMatchDialog, RulePreviewDialog } from "../dialogs/RuleDialogs";
import { PermissionDialog, PickFolderDialog } from "../dialogs/ScanDialogs";
import { CancelTransferDialog, IncomingConflictDialog } from "../dialogs/TransferDialogs";
import { cx } from "../lib/cx";
import { useApp, type ModalSpec } from "../state/AppContext";

function renderDialog(m: ModalSpec) {
  switch (m.type) {
    case "pickFolder":
      return <PickFolderDialog />;
    case "permission":
      return <PermissionDialog folder={m.folder} />;
    case "categoryPreview":
      return <CategoryPreviewDialog />;
    case "operation":
      return <OperationDialog />;
    case "confirmReplace":
      return <ConfirmReplaceDialog onConfirm={m.onConfirm} />;
    case "undo":
      return <UndoDialog id={m.id} />;
    case "keepOneCopy":
      return <KeepOneCopyDialog />;
    case "duplicatesConfirm":
      return <DuplicatesConfirmDialog mode={m.mode} />;
    case "ruleEdit":
      return <RuleEditDialog id={m.id} />;
    case "rulePreview":
      return <RulePreviewDialog id={m.id} />;
    case "ruleNoMatch":
      return <RuleNoMatchDialog name={m.name} />;
    case "pair":
      return <PairDialog id={m.id} code={m.code} />;
    case "forget":
      return <ForgetDeviceDialog id={m.id} />;
    case "incomingPair":
      return <IncomingPairDialog />;
    case "cancelTransfer":
      return <CancelTransferDialog />;
    case "incomingConflict":
      return <IncomingConflictDialog />;
  }
}

const WIDE: ModalSpec["type"][] = ["categoryPreview", "rulePreview"];

export function ModalHost() {
  const { modal, modalKey } = useApp();
  const ref = useRef<HTMLDivElement>(null);

  // Move focus into the dialog each time a new one opens.
  useEffect(() => {
    if (!modal || !ref.current) return;
    const target = ref.current.querySelector<HTMLElement>("[data-focus]") || ref.current.querySelector("button");
    target?.focus();
  }, [modalKey]);

  return (
    <div className={cx("scrim", modal && "on")}>
      <div ref={ref} className={cx("modal", modal && WIDE.includes(modal.type) && "wide")} role="dialog" aria-modal="true">
        {modal && <DialogSlot key={modalKey} spec={modal} />}
      </div>
    </div>
  );
}

function DialogSlot({ spec }: { spec: ModalSpec }) {
  return renderDialog(spec);
}

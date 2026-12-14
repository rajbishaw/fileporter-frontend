import type { AcceptTransferRequest } from "@bindings/AcceptTransferRequest";
import type { ApplyRequest } from "@bindings/ApplyRequest";
import type { ApplySelectedRequest } from "@bindings/ApplySelectedRequest";
import type { CancelRequest } from "@bindings/CancelRequest";
import type { Capabilities } from "@bindings/Capabilities";
import type { CategorizePreviewRequest } from "@bindings/CategorizePreviewRequest";
import type { CategorySummary } from "@bindings/CategorySummary";
import type { Device } from "@bindings/Device";
import type { DuplicatesPreviewRequest } from "@bindings/DuplicatesPreviewRequest";
import type { DuplicatesListRequest } from "@bindings/DuplicatesListRequest";
import type { DuplicatesPage } from "@bindings/DuplicatesPage";
import type { DuplicatesCheckStatus } from "@bindings/DuplicatesCheckStatus";
import type { DuplicatesFindRequest } from "@bindings/DuplicatesFindRequest";
import type { DeviceRef } from "@bindings/DeviceRef";
import type { FileDetail } from "@bindings/FileDetail";
import type { FileItem } from "@bindings/FileItem";
import type { FileListRequest } from "@bindings/FileListRequest";
import type { GrantFolderRequest } from "@bindings/GrantFolderRequest";
import type { GrantFolderResponse } from "@bindings/GrantFolderResponse";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { HistoryListRequest } from "@bindings/HistoryListRequest";
import type { IdRequest } from "@bindings/IdRequest";
import type { JobStarted } from "@bindings/JobStarted";
import type { ManualDeviceRequest } from "@bindings/ManualDeviceRequest";
import type { OperationDetail } from "@bindings/OperationDetail";
import type { OperationDetailRequest } from "@bindings/OperationDetailRequest";
import type { OperationSummary } from "@bindings/OperationSummary";
import type { Page } from "@bindings/Page";
import type { PairingRef } from "@bindings/PairingRef";
import type { PairingStarted } from "@bindings/PairingStarted";
import type { PairRespondRequest } from "@bindings/PairRespondRequest";
import type { PickedItems } from "@bindings/PickedItems";
import type { PickItemsRequest } from "@bindings/PickItemsRequest";
import type { PingResponse } from "@bindings/PingResponse";
import type { Plan } from "@bindings/Plan";
import type { PlannedAction } from "@bindings/PlannedAction";
import type { PlanActionsRequest } from "@bindings/PlanActionsRequest";
import type { ResolveConflictRequest } from "@bindings/ResolveConflictRequest";
import type { Rule } from "@bindings/Rule";
import type { RulePreviewRequest } from "@bindings/RulePreviewRequest";
import type { ScanRef } from "@bindings/ScanRef";
import type { ScanRequest } from "@bindings/ScanRequest";
import type { ScanStarted } from "@bindings/ScanStarted";
import type { ScanSummary } from "@bindings/ScanSummary";
import type { SendRequest } from "@bindings/SendRequest";
import type { Settings } from "@bindings/Settings";
import type { SettingsPatch } from "@bindings/SettingsPatch";
import type { SimulateJobRequest } from "@bindings/SimulateJobRequest";
import type { TransferRef } from "@bindings/TransferRef";
import type { TransferStarted } from "@bindings/TransferStarted";
import type { TransferSummary } from "@bindings/TransferSummary";
import type { TransfersListRequest } from "@bindings/TransfersListRequest";
import type { UpdateInfo } from "@bindings/UpdateInfo";
import { call } from "./call";

export const api = {
  appPing: () => call<PingResponse>("app_ping"),
  platformCapabilities: () => call<Capabilities>("platform_capabilities"),
  appUpdateCheck: () => call<UpdateInfo | null>("app_update_check"),
  appUpdateInstall: () => call<null>("app_update_install"),
  settingsGet: () => call<Settings>("settings_get"),
  settingsSet: (req: SettingsPatch) => call<Settings>("settings_set", req),
  operationCancel: (req: CancelRequest) => call<null>("operation_cancel", req),
  devSimulateJob: (req: SimulateJobRequest) => call<JobStarted>("dev_simulate_job", req),
  foldersGrant: (req?: GrantFolderRequest) => call<GrantFolderResponse>("folders_grant", req),
  foldersList: () => call<GrantedFolder[]>("folders_list"),
  foldersRevoke: (req: IdRequest) => call<null>("folders_revoke", req),
  filesScan: (req: ScanRequest) => call<ScanStarted>("files_scan", req),
  filesCancel: (req: CancelRequest) => call<null>("files_cancel", req),
  filesList: (req: FileListRequest) => call<Page<FileItem>>("files_list", req),
  filesGetMetadata: (req: IdRequest) => call<FileDetail>("files_get_metadata", req),
  filesThumbnail: (req: IdRequest) => call<string | null>("files_thumbnail", req),
  filesReveal: (req: IdRequest) => call<null>("files_reveal", req),
  scansLatest: () => call<ScanSummary | null>("scans_latest"),
  categoriesSummary: (req: ScanRef) => call<CategorySummary[]>("categories_summary", req),
  categorizePreview: (req: CategorizePreviewRequest) => call<Plan>("categorize_preview", req),
  operationApply: (req: ApplyRequest) => call<JobStarted>("operation_apply", req),
  operationApplySelected: (req: ApplySelectedRequest) => call<JobStarted>("operation_apply_selected", req),
  historyList: (req?: HistoryListRequest) => call<Page<OperationSummary>>("history_list", req),
  operationDetail: (req: OperationDetailRequest) => call<OperationDetail>("operation_detail", req),
  duplicatesList: (req: DuplicatesListRequest) => call<DuplicatesPage>("duplicates_list", req),
  planActions: (req: PlanActionsRequest) => call<Page<PlannedAction>>("plan_actions", req),
  operationUndo: (req: IdRequest) => call<JobStarted>("operation_undo", req),
  duplicatesFind: (req: ScanRef) => call<JobStarted>("duplicates_find", req),
  duplicatesCheckStatus: (req: DuplicatesFindRequest) => call<DuplicatesCheckStatus | null>("duplicates_check_status", req),
  duplicatesPreview: (req: DuplicatesPreviewRequest) => call<Plan>("duplicates_preview", req),
  rulesList: () => call<Rule[]>("rules_list"),
  rulesSave: (req: Rule) => call<Rule>("rules_save", req),
  rulesDelete: (req: IdRequest) => call<null>("rules_delete", req),
  rulesPreview: (req: RulePreviewRequest) => call<Plan>("rules_preview", req),
  devicesDiscoverStart: () => call<null>("devices_discover_start"),
  devicesDiscoverStop: () => call<null>("devices_discover_stop"),
  devicesList: () => call<Device[]>("devices_list"),
  devicesAddManual: (req: ManualDeviceRequest) => call<Device>("devices_add_manual", req),
  devicesForget: (req: DeviceRef) => call<null>("devices_forget", req),
  pairRequest: (req: DeviceRef) => call<PairingStarted>("pair_request", req),
  pairRespond: (req: PairRespondRequest) => call<null>("pair_respond", req),
  pairCancel: (req: PairingRef) => call<null>("pair_cancel", req),
  transferPickItems: (req: PickItemsRequest) => call<PickedItems>("transfer_pick_items", req),
  transferSend: (req: SendRequest) => call<TransferStarted>("transfer_send", req),
  transferCancel: (req: TransferRef) => call<null>("transfer_cancel", req),
  transferRetry: (req: TransferRef) => call<TransferStarted>("transfer_retry", req),
  transferAccept: (req: AcceptTransferRequest) => call<null>("transfer_accept", req),
  transferDecline: (req: TransferRef) => call<null>("transfer_decline", req),
  transferResolveConflict: (req: ResolveConflictRequest) => call<null>("transfer_resolve_conflict", req),
  transfersList: (req?: TransfersListRequest) => call<Page<TransferSummary>>("transfers_list", req),
};

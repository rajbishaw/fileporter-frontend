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
import type { CleanupPreviewRequest } from "@bindings/CleanupPreviewRequest";
import type { DeviceSelf } from "@bindings/DeviceSelf";
import type { DismissalsChanged } from "@bindings/DismissalsChanged";
import type { DuplicateGroupRef } from "@bindings/DuplicateGroupRef";
import type { DuplicatesFindRequest } from "@bindings/DuplicatesFindRequest";
import type { FolderDuplicatesListRequest } from "@bindings/FolderDuplicatesListRequest";
import type { FolderDuplicatesPage } from "@bindings/FolderDuplicatesPage";
import type { FolderPathsRequest } from "@bindings/FolderPathsRequest";
import type { HistoryItemRef } from "@bindings/HistoryItemRef";
import type { HistoryPruneRequest } from "@bindings/HistoryPruneRequest";
import type { HistoryPruneResult } from "@bindings/HistoryPruneResult";
import type { OverviewSummary } from "@bindings/OverviewSummary";
import type { RegenerableFolders } from "@bindings/RegenerableFolders";
import type { RulesReorderRequest } from "@bindings/RulesReorderRequest";
import type { RuleSuggestion } from "@bindings/RuleSuggestion";
import type { SuggestionIdsRequest } from "@bindings/SuggestionIdsRequest";
import type { SuggestionsListRequest } from "@bindings/SuggestionsListRequest";
import type { SuggestionsPage } from "@bindings/SuggestionsPage";
import type { SuggestionsRestoreRequest } from "@bindings/SuggestionsRestoreRequest";
import type { TransferItem } from "@bindings/TransferItem";
import type { TransferItemRef } from "@bindings/TransferItemRef";
import type { TransferItemsRequest } from "@bindings/TransferItemsRequest";
import type { UndoRequest } from "@bindings/UndoRequest";
import type { DuplicatesCheckStatus } from "@bindings/DuplicatesCheckStatus";
import type { UpdateInfo } from "@bindings/UpdateInfo";
import type { VolumeStorageSummary } from "@bindings/VolumeStorageSummary";
import type { SpaceInsightsSummary } from "@bindings/SpaceInsightsSummary";
import type { SpaceInsightsPreviewRequest } from "@bindings/SpaceInsightsPreviewRequest";
import { call } from "./call";

export const api = {
  appPing: () => call<PingResponse>("app_ping"),
  platformCapabilities: () => call<Capabilities>("platform_capabilities"),
  storageVolumes: () => call<VolumeStorageSummary>("storage_volumes"),
  spaceInsights: () => call<SpaceInsightsSummary>("space_insights"),
  spaceInsightsPreview: (req: SpaceInsightsPreviewRequest) => call<Plan>("space_insights_preview", req),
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
  operationUndo: (req: UndoRequest) => call<JobStarted>("operation_undo", req),
  duplicatesFind: (req: DuplicatesFindRequest) => call<JobStarted>("duplicates_find", req),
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
  overviewSummary: () => call<OverviewSummary>("overview_summary"),
  historyPrune: (req: HistoryPruneRequest) => call<HistoryPruneResult>("history_prune", req),
  historyItemThumbnail: (req: HistoryItemRef) => call<string | null>("history_item_thumbnail", req),
  duplicatesKeepGroup: (req: DuplicateGroupRef) => call<null>("duplicates_keep_group", req),
  duplicatesUnkeepGroup: (req: DuplicateGroupRef) => call<null>("duplicates_unkeep_group", req),
  regenerableFoldersList: (req: ScanRef) => call<RegenerableFolders>("regenerable_folders_list", req),
  regenerableFoldersPreview: (req: FolderPathsRequest) => call<Plan>("regenerable_folders_preview", req),
  folderDuplicatesList: (req: FolderDuplicatesListRequest) => call<FolderDuplicatesPage>("folder_duplicates_list", req),
  folderDuplicatesPreview: (req: FolderPathsRequest) => call<Plan>("folder_duplicates_preview", req),
  rulesReorder: (req: RulesReorderRequest) => call<Rule[]>("rules_reorder", req),
  rulesSuggestions: () => call<RuleSuggestion[]>("rules_suggestions"),
  suggestionsList: (req: SuggestionsListRequest) => call<SuggestionsPage>("suggestions_list", req),
  suggestionsDismiss: (req: SuggestionIdsRequest) => call<DismissalsChanged>("suggestions_dismiss", req),
  suggestionsRestore: (req: SuggestionsRestoreRequest) => call<DismissalsChanged>("suggestions_restore", req),
  cleanupPreview: (req: CleanupPreviewRequest) => call<Plan>("cleanup_preview", req),
  deviceSelf: () => call<DeviceSelf>("device_self"),
  transferResume: (req: TransferRef) => call<null>("transfer_resume", req),
  transferItems: (req: TransferItemsRequest) => call<Page<TransferItem>>("transfer_items", req),
  transferItemThumbnail: (req: TransferItemRef) => call<string | null>("transfer_item_thumbnail", req),
  appUpdateCheck: () => call<UpdateInfo | null>("app_update_check"),
  appUpdateInstall: () => call<null>("app_update_install"),
  duplicatesCheckStatus: (req: DuplicatesFindRequest) => call<DuplicatesCheckStatus | null>("duplicates_check_status", req),
};

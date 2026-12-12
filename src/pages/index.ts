import type { PageDef, PageKey } from "../types";
import { categoriesPage } from "./Categories";
import { devicesPage } from "./Devices";
import { duplicatesPage } from "./Duplicates";
import { historyPage } from "./History";
import { aiPage, qrPage, searchPage, storagePage } from "./Insights";
import { overviewPage } from "./Overview";
import { rulesPage } from "./Rules";
import { scanPage } from "./Scan";
import { sendPage } from "./Send";
import { settingsPage } from "./Settings";
import { transfersPage } from "./Transfers";

export const PAGES: Record<PageKey, PageDef> = {
  overview: overviewPage,
  scan: scanPage,
  categories: categoriesPage,
  duplicates: duplicatesPage,
  rules: rulesPage,
  history: historyPage,
  devices: devicesPage,
  send: sendPage,
  transfers: transfersPage,
  storage: storagePage,
  ai: aiPage,
  search: searchPage,
  qr: qrPage,
  settings: settingsPage,
};

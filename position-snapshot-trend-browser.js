import {
  buildPositionSnapshotTrend,
  summarizePositionSnapshotTrend
} from "./lib/position-snapshot-trend.js";
import { comparePositionSnapshots } from "./lib/position-snapshot-comparison.js";
import { calculatePortfolioComposition } from "./lib/portfolio-analytics.js";
import { normalizeBackupImportPayload } from "./lib/backup-import.js";

window.buildPositionSnapshotTrend = buildPositionSnapshotTrend;
window.summarizePositionSnapshotTrend = summarizePositionSnapshotTrend;
window.comparePositionSnapshots = comparePositionSnapshots;
window.calculatePortfolioComposition = calculatePortfolioComposition;
window.normalizeBackupImportPayload = normalizeBackupImportPayload;

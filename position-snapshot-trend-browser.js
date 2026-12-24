import { buildPositionSnapshotTrend } from "./lib/position-snapshot-trend.js";
import { comparePositionSnapshots } from "./lib/position-snapshot-comparison.js";
import { calculatePortfolioComposition } from "./lib/portfolio-analytics.js";
import { normalizeBackupImportPayload } from "./lib/backup-import.js";

window.buildPositionSnapshotTrend = buildPositionSnapshotTrend;
window.comparePositionSnapshots = comparePositionSnapshots;
window.calculatePortfolioComposition = calculatePortfolioComposition;
window.normalizeBackupImportPayload = normalizeBackupImportPayload;

import {
  dashboardCoverageStatePresentation,
  formatDashboardCoverageMetadata,
  resolveDashboardCoverage
} from "./lib/dashboard-coverage.js";

window.AetherTermDashboardCoverage = Object.freeze({
  dashboardCoverageStatePresentation,
  formatDashboardCoverageMetadata,
  resolveDashboardCoverage
});

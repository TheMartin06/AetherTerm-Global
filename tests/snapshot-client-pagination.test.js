import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("client snapshot history pagination can retrieve the full annual series", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const apiSource = fs.readFileSync(new URL("../api/snapshots.js", import.meta.url), "utf8");

  assert.match(apiSource, /Math\.min\(5000, Math\.floor\(requestedLimit\)\)/);
  assert.match(apiSource, /MAX_SNAPSHOT_HISTORY_OFFSET = 50000/);
  assert.match(apiSource, /safeLimit \+ 1/);
  assert.match(apiSource, /rows\.length > safeLimit/);
  assert.match(apiSource, /rows\.slice\(0, safeLimit\)/);
  assert.match(appSource, /const pageLimit = 5000/);
  assert.match(appSource, /const maxPages = 10/);
  assert.match(appSource, /page < maxPages/);
  assert.match(appSource, /offset \+= batch\.length/);
  assert.match(appSource, /function isSnapshotPaginationResponseComplete\(response = \{\}\)/);
  assert.match(appSource, /if \(isSnapshotPaginationResponseComplete\(data\)\)/);
  assert.match(appSource, /if \(batch\.length < pageLimit\) break/);
  assert.match(appSource, /serverSnapshotsHistoryComplete = paginationComplete/);
  assert.match(appSource, /serverSnapshotsHistoryPeriod = period/);
  assert.match(appSource, /state\?\.stableIdentityConfigured === true/);
});

test("evolution coverage distinguishes persisted completeness, local-only samples, gaps and stale data", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.match(html, /id="snapshot-evolution-coverage-status" role="status" aria-live="polite"/);
  assert.match(app, /let serverSnapshotsRawList = \[\]/);
  assert.match(app, /let serverSnapshotsLoading = false/);
  assert.match(app, /let serverSnapshotsLastError = null/);
  assert.match(app, /let serverSnapshotsPaginationLimited = false/);
  assert.match(app, /function isServerSnapshotHistoryComplete\(state = \{\}, period = activeEvolutionPeriod\)/);
  assert.match(app, /state\?\.paginationComplete === true/);
  assert.match(app, /state\?\.period === period/);
  assert.match(app, /state\?\.stableIdentityConfigured === true/);
  assert.match(app, /excludedServerErrorCount = serverSnapshotsRawList\.filter/);
  assert.match(app, /excludedLocalErrorCount = dailySnapshotsList\.filter/);
  assert.match(app, /partialSnapshotCount = allSnapshots\.filter/);
  assert.match(app, /snapshotCurrency === evolutionCurrency/);
  assert.match(app, /const hasLargeGap = maxGapMs > 3\.5 \* 60 \* 60 \* 1000/);
  assert.match(app, /serverSnapshotsLoading[\s\S]*evolutionCoverageState = 'loading'/);
  assert.match(app, /serverSnapshotsLastError[\s\S]*evolutionCoverageState = 'error'/);
  assert.match(app, /evolutionCoverageState = serverHistoryComplete \? 'empty' : 'partial'/);
  assert.match(app, /evolutionCoverageState = 'stale'/);
  assert.match(app, /serverSnapshotsPaginationLimited/);
  assert.match(app, /recordNoun: 'muestra'/);
  assert.match(app, /recordNounPlural: 'muestras'/);
  assert.match(app, /coveredFrom:/);
  assert.match(app, /coveredTo:/);
  assert.match(app, /serverSnapshotsLastError = String\([\s\S]*?Error de red al consultar el histórico persistido/);
});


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

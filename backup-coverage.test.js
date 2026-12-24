import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

describe("UI — cobertura real de copias locales y exportaciones", () => {
  it("explica que JSON es una copia local y no un backup del servidor o de Neon", () => {
    assert.match(html, /id="backup-status-summary" role="status" aria-live="polite"/);
    assert.match(html, /únicamente datos locales del navegador/);
    assert.match(html, /No incluye credenciales, historial del servidor, actividad de Trading 212 ni snapshots persistidos en Neon/);
    assert.match(app, /function getLocalBackupRecordCount\(\)/);
    assert.match(app, /function countNormalizedBackupEntries\(backup = \{\}\)/);
    assert.match(app, /function setBackupCoverageStatus\(state, summary, metadata = \{\}\)/);
    assert.match(app, /requestedPeriod: 'JSON local'/);
    assert.match(app, /No incluye credenciales, historial del servidor ni snapshots persistidos en Neon/);
  });

  it("distingue exportación, importación en curso, éxito y fallo sin borrar el estado previo", () => {
    assert.match(app, /setBackupCoverageStatus\('loading', 'Validando la copia JSON local/);
    assert.match(app, /setBackupCoverageStatus\('error', 'El JSON no tiene una estructura de copia compatible/);
    assert.match(app, /setBackupCoverageStatus\(\s*'ready',\s*'Copia local restaurada desde '/);
    assert.match(app, /Los datos locales anteriores se conservan/);
    assert.match(app, /Copia JSON local descargada/);
    assert.match(app, /showToast\('Copia de seguridad restaurada\.', 'success'\)/);
  });

  it("distingue historial no consultado, vacío confirmado, parcial, antiguo y error en CSV de dividendos/órdenes", () => {
    assert.match(app, /function getT212HistorySectionExportCoverage\(section\)/);
    assert.match(app, /const errorMessage = String\(t212ActivityState\.sectionErrors\?\.\[section\] \|\| ''\)/);
    assert.match(app, /if \(hasError\) state = 'error'/);
    assert.match(app, /sectionErrors: \{ transactions: null, dividends: null, orders: null \}/);
    assert.match(app, /t212ActivityState\.sectionErrors = \{[\s\S]{0,180}orders: sectionErrors\.orders \|\| null/);
    assert.match(app, /else if \(complete\) state = isStale \? 'stale' : \(rows\.length \? 'ready' : 'empty'\)/);
    assert.match(app, /else if \(hasAttempt\) state = 'partial'/);
    assert.match(app, /sectionCoverage\.state === 'not_requested'/);
    assert.match(app, /sectionCoverage\.state === 'empty'/);
    assert.match(app, /sectionCoverage\.state === 'error'/);
    assert.match(app, /sectionCoverage\.state === 'stale'/);
    assert.match(app, /const partial = !sectionCoverage\.complete \|\| unconvertedCount > 0/);
    assert.match(app, /CSV de órdenes descargado con/);
    assert.match(app, /Trading 212 todavía no ha confirmado el final de la sección/);
  });

  it("protege los campos de texto contra fórmulas CSV sin convertir números negativos en texto", () => {
    assert.match(app, /function escapeCsvSafeDataCell\(value\)/);
    assert.match(app, /if \(typeof value === 'number' && Number\.isFinite\(value\)\) return escapeCsvCell\(value\)/);
    assert.match(app, /test\(raw\.trim\(\)\)\) return escapeCsvCell\(raw\)/);
    assert.match(app, /return escapeCsvSpreadsheetTextCell\(raw\)/);
    assert.match(app, /\.map\(escapeCsvSafeDataCell\)\.join\(';'\)/);
  });

  it("explica celdas vacías por valoraciones o conversiones no comparables", () => {
    assert.match(app, /const unvaluedCount = lastDedupedPositions\.filter/);
    assert.match(app, /no tienen valoración comparable y sus celdas quedan vacías/);
    assert.match(app, /const unconvertedCount = divs\.filter/);
    assert.match(app, /Las celdas no convertibles quedan vacías/);
    assert.match(app, /falta una divisa base válida de la cuenta/);
  });
});

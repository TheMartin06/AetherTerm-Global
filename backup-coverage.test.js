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

  it("no presenta un historial de dividendos u órdenes incompleto como exportación vacía", () => {
    assert.match(app, /const confirmedEmpty = t212ActivityState\.doneSections\?\.dividends === true/);
    assert.match(app, /El historial de dividendos no está completo; no se confirma un CSV vacío/);
    assert.match(app, /const confirmedEmpty = t212ActivityState\.doneSections\?\.orders === true/);
    assert.match(app, /El historial de órdenes no está completo; no se confirma un CSV vacío/);
    assert.match(app, /const partial = !sectionComplete \|\| unconvertedCount > 0/);
    assert.match(app, /CSV de órdenes descargado como subtotal/);
  });

  it("explica celdas vacías por valoraciones o conversiones no comparables", () => {
    assert.match(app, /const unvaluedCount = lastDedupedPositions\.filter/);
    assert.match(app, /no tienen valoración comparable y sus celdas quedan vacías/);
    assert.match(app, /const unconvertedCount = divs\.filter/);
    assert.match(app, /Las celdas no convertibles quedan vacías/);
    assert.match(app, /falta una divisa base válida de la cuenta/);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeBackupImportPayload } from "./lib/backup-import.js";

describe("Importación de backups — compatibilidad y normalización", () => {
  it("restaura los campos compatibles de una copia v1.11 sin exigir cambio de versión", () => {
    const result = normalizeBackupImportPayload({
      version: "v1.11.0",
      favorites: ["aapl", " MSFT "],
      assetNotes: { AAPL: "Seguimiento de resultados" },
      triggeredAlerts: ["AAPL:price", 42],
      dailySnapshots: [{ dayKey: "2026-12-17", total: 250 }],
      tickerTape: [{ description: "Apple", proName: "NASDAQ:AAPL" }],
      symbolOverrides: { AAPL: "NASDAQ:AAPL" }
    }, 10);

    assert.equal(result.ok, true);
    assert.equal(result.sourceVersion, "v1.11.0");
    assert.deepEqual(result.data.favorites, ["AAPL", "MSFT"]);
    assert.deepEqual(result.data.assetNotes, { AAPL: "Seguimiento de resultados" });
    assert.deepEqual(result.data.triggeredAlerts, ["AAPL:price", "42"]);
    assert.deepEqual(result.data.dailySnapshots, [{ dayKey: "2026-12-17", total: 250 }]);
    assert.deepEqual(result.data.tickerTape, [{ description: "Apple", proName: "NASDAQ:AAPL" }]);
    assert.deepEqual(result.data.symbolOverrides, { AAPL: "NASDAQ:AAPL" });
  });

  it("acepta copias antiguas sin campo version y no depende del número de versión", () => {
    const result = normalizeBackupImportPayload({
      favorites: ["AAPL"],
      dailySnapshots: []
    });
    assert.equal(result.ok, true);
    assert.equal(result.sourceVersion, "legacy");
    assert.deepEqual(result.data.favorites, ["AAPL"]);
    assert.deepEqual(result.data.dailySnapshots, []);
  });

  it("rechaza raíces nulas, primitivas o arrays", () => {
    for (const input of [null, undefined, [], ["AAPL"], "backup", 12, true]) {
      const result = normalizeBackupImportPayload(input);
      assert.equal(result.ok, false);
      assert.equal(result.reason, "invalid_root");
    }
  });

  it("ignora mapas malformados y valores array donde se esperan objetos", () => {
    const result = normalizeBackupImportPayload({
      assetNotes: ["not", "a", "map"],
      symbolOverrides: ["not", "a", "map"],
      tickerTape: ["not", "a", "ticker"],
      favorites: [null, {}],
      triggeredAlerts: [false, {}],
      dailySnapshots: [null, [], "not a snapshot"]
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.data, {});
  });

  it("filtra claves peligrosas de mapas sin perder entradas válidas", () => {
    const assetNotes = JSON.parse('{"__proto__":"bad","constructor":"bad","AAPL":"ok"}');
    const symbolOverrides = JSON.parse('{"prototype":"bad","MSFT":"NASDAQ:MSFT"}');
    const result = normalizeBackupImportPayload({ assetNotes, symbolOverrides });

    assert.deepEqual(result.data.assetNotes, { AAPL: "ok" });
    assert.deepEqual(result.data.symbolOverrides, { MSFT: "NASDAQ:MSFT" });
    assert.equal(Object.prototype.polluted, undefined);
  });

  it("limita el historial diario sin cambiar el orden de los registros válidos", () => {
    const dailySnapshots = [
      { dayKey: "2026-12-15" },
      { dayKey: "2026-12-16" },
      { dayKey: "2026-12-17" },
      { dayKey: "2026-12-18" }
    ];
    const result = normalizeBackupImportPayload({ dailySnapshots }, 2);
    assert.deepEqual(result.data.dailySnapshots, dailySnapshots.slice(-2));
  });

  it("filtra la barra de cotización a entradas con descripción y símbolo utilizables", () => {
    const result = normalizeBackupImportPayload({
      tickerTape: [
        { description: "Apple", proName: "NASDAQ:AAPL" },
        { description: "", proName: "NASDAQ:MSFT" },
        { description: "Malformed", proName: null },
        ["not", "an", "object"]
      ]
    });
    assert.deepEqual(result.data.tickerTape, [
      { description: "Apple", proName: "NASDAQ:AAPL" }
    ]);
  });

  it("normaliza favoritos y alertas duplicados sin cambiar los valores de notas", () => {
    const result = normalizeBackupImportPayload({
      favorites: [" aapl ", "AAPL", "MSFT"],
      triggeredAlerts: ["alert-1", " alert-1 ", 7, 7],
      assetNotes: { AAPL: "  nota  " }
    });
    assert.deepEqual(result.data.favorites, ["AAPL", "MSFT"]);
    assert.deepEqual(result.data.triggeredAlerts, ["alert-1", "7"]);
    assert.equal(result.data.assetNotes.AAPL, "  nota  ");
  });
});

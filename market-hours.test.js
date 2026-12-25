import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  getMarketSessionStatusNow,
  marketSessions
} from "./lib/market-hours.js";

const getSession = (key) => marketSessions.find((session) => session.key === key);

describe("Horarios bursátiles — zona horaria local y horario de verano", () => {
  it("define sesiones regulares con la zona horaria del mercado correspondiente", () => {
    assert.deepEqual(
      marketSessions.map((session) => [session.key, session.timeZone, session.startMinutes, session.endMinutes]),
      [
        ["BME", "Europe/Madrid", 540, 1050],
        ["XETRA", "Europe/Berlin", 540, 1050],
        ["LSE", "Europe/London", 480, 990],
        ["US", "America/New_York", 570, 960]
      ]
    );
  });

  it("calcula Nueva York correctamente durante el desfase de cambio horario de marzo", () => {
    const status = getMarketSessionStatusNow(
      getSession("US"),
      new Date("2026-03-16T13:30:00.000Z")
    );
    assert.equal(status.open, true);
    assert.equal(status.localTime, "09:30");
    assert.equal(status.timeZone, "America/New_York");
    assert.match(status.label, /En horario habitual/);
  });

  it("calcula Nueva York correctamente durante el desfase de cambio horario de octubre", () => {
    const status = getMarketSessionStatusNow(
      getSession("US"),
      new Date("2026-10-27T13:30:00.000Z")
    );
    assert.equal(status.open, true);
    assert.equal(status.localTime, "09:30");
  });

  it("usa límites inclusivo al abrir y exclusivo al cerrar", () => {
    const us = getSession("US");
    assert.equal(
      getMarketSessionStatusNow(us, new Date("2026-07-15T13:30:00.000Z")).open,
      true
    );
    const closing = getMarketSessionStatusNow(
      us,
      new Date("2026-07-15T20:00:00.000Z")
    );
    assert.equal(closing.open, false);
    assert.equal(closing.state, "regular_closed");
  });

  it("mantiene los horarios locales de BME, Xetra y Londres durante el verano europeo", () => {
    const summerOpen = new Date("2026-07-15T07:00:00.000Z");
    for (const key of ["BME", "XETRA", "LSE"]) {
      const status = getMarketSessionStatusNow(getSession(key), summerOpen);
      assert.equal(status.open, true, key);
    }
    assert.equal(getMarketSessionStatusNow(getSession("LSE"), summerOpen).localTime, "08:00");
    assert.equal(getMarketSessionStatusNow(getSession("XETRA"), summerOpen).localTime, "09:00");
  });

  it("distingue fin de semana de una sesión ordinaria cerrada", () => {
    const status = getMarketSessionStatusNow(
      getSession("BME"),
      new Date("2026-07-18T11:00:00.000Z")
    );
    assert.equal(status.open, false);
    assert.equal(status.state, "weekend");
    assert.match(status.label, /fin de semana/);
  });

  it("no inventa un estado si la fecha o la zona horaria no son válidas", () => {
    assert.equal(getMarketSessionStatusNow(getSession("US"), new Date("invalid")).state, "error");
    assert.equal(
      getMarketSessionStatusNow({ timeZone: "Mars/Olympus", startMinutes: 10, endMinutes: 20 }).state,
      "error"
    );
  });
});

describe("UI — horario local de mercados y limitaciones explícitas", () => {
  it("usa el adaptador de zona horaria y avisa de festivos y cierres especiales", () => {
    const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
    const serviceWorker = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");

    assert.match(html, /id="market-hours-limitations"/);
    assert.match(html, /no verifica festivos, cierres anticipados, subastas ni interrupciones/i);
    assert.match(html, /<script type="module" src="market-hours-browser\.js"><\/script>/);
    assert.match(app, /function getMarketSessions\(\)/);
    assert.match(app, /let lastMarketHoursRenderMinute = null/);
    assert.match(app, /const currentMinute = Math\.floor\(now\.getTime\(\) \/ 60000\)/);
    assert.match(app, /if \(lastMarketHoursRenderMinute === currentMinute\) return/);
    assert.match(app, /window\.AetherTermMarketHours\?\.getMarketSessionStatusNow/);
    assert.match(app, /Horario habitual/);
    assert.match(serviceWorker, /\.\/market-hours-browser\.js/);
    assert.match(serviceWorker, /\.\/lib\/market-hours\.js/);
  });
});

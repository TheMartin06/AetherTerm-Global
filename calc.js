(function (root, factory) {
  const exported = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }
  if (root) {
    root.AetherCalc = exported;
    root.calcPosition = exported.calcPosition;
  }
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function calcPosition({ capital, entry, sl, fxToEur, mode = "INVEST", riskPct = 0.015 }) {
    const numCapital = Number(capital);
    const numEntry = Number(entry);
    const numSl = Number(sl);
    const numFx = Number(fxToEur);
    const numRiskPct = Number(riskPct);

    if (
      !Number.isFinite(numCapital) || numCapital < 0 ||
      !Number.isFinite(numEntry) || numEntry <= 0 ||
      !Number.isFinite(numSl) || numSl <= 0 ||
      !Number.isFinite(numFx) || numFx <= 0 ||
      !Number.isFinite(numRiskPct) || numRiskPct <= 0
    ) {
      return null;
    }

    const normalizedMode = String(mode || "INVEST").toUpperCase() === "CFD" ? "CFD" : "INVEST";
    const isLong = numEntry >= numSl;
    const dist = Math.abs(numEntry - numSl);
    const tpPrice = isLong ? numEntry + dist * 2 : numEntry - dist * 2;
    if (!Number.isFinite(tpPrice) || tpPrice <= 0) {
      return null;
    }

    if (numCapital === 0 || dist === 0) {
      return {
        units: 0,
        actualRiskEur: 0,
        exposureEur: 0,
        tpPrice,
        actualRewardEur: 0,
        isLong,
        cappedByCash: false
      };
    }

    const maxRiskEur = numCapital * numRiskPct;
    const riskPerUnitEur = dist * numFx;
    let units = maxRiskEur / riskPerUnitEur;
    let cappedByCash = false;

    if (normalizedMode === "INVEST") {
      const maxAffordableUnits = numCapital / (numEntry * numFx);
      if (units > maxAffordableUnits) {
        units = maxAffordableUnits;
        cappedByCash = true;
      }
    }

    const exposureEur = units * numEntry * numFx;
    const actualRiskEur = units * dist * numFx;
    const actualRewardEur = actualRiskEur * 2;

    if (
      !Number.isFinite(units) ||
      !Number.isFinite(actualRiskEur) ||
      !Number.isFinite(exposureEur) ||
      !Number.isFinite(tpPrice) ||
      !Number.isFinite(actualRewardEur)
    ) {
      return null;
    }

    return {
      units,
      actualRiskEur,
      exposureEur,
      tpPrice,
      actualRewardEur,
      isLong,
      cappedByCash
    };
  }

  return { calcPosition };
}));

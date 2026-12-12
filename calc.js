/**
 * Cálculo puro de tamaño de posición y gestión de riesgo (1.5% por operación).
 * Compatible tanto con navegador (window.calcPosition) como con Node.js (module.exports).
 */
function calcPosition({ capital, entry, sl, fxToEur, mode = 'INVEST' }) {
  const cap = Number(capital);
  const ent = Number(entry);
  const stop = Number(sl);
  const fx = Number(fxToEur);

  if (
    !Number.isFinite(cap) || cap <= 0 ||
    !Number.isFinite(ent) || ent <= 0 ||
    !Number.isFinite(stop) || stop <= 0 ||
    !Number.isFinite(fx) || fx <= 0 ||
    ent === stop
  ) {
    return {
      units: 0,
      notionalEur: 0,
      actualRiskEur: 0,
      actualRewardEur: 0,
      tpPrice: ent > 0 ? ent : 0,
      cappedByCash: false,
      isLong: ent >= stop
    };
  }

  const isLong = ent >= stop;
  const riskEur = cap * 0.015;
  const dist = Math.abs(ent - stop);
  const tpPrice = isLong ? ent + dist * 2 : ent - dist * 2;

  const riskPerUnitEur = dist * fx;
  let units = riskPerUnitEur > 0 ? (riskEur / riskPerUnitEur) : 0;

  let cappedByCash = false;
  if (String(mode).toUpperCase() === 'INVEST') {
    const maxAffordableUnits = cap / (ent * fx);
    if (units > maxAffordableUnits) {
      units = maxAffordableUnits;
      cappedByCash = true;
    }
  }

  const notionalEur = units * ent * fx;
  const actualRiskEur = units * dist * fx;
  const actualRewardEur = actualRiskEur * 2;

  return {
    units,
    notionalEur,
    actualRiskEur,
    actualRewardEur,
    tpPrice,
    cappedByCash,
    isLong
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { calcPosition };
} else if (typeof window !== 'undefined') {
  window.calcPosition = calcPosition;
}

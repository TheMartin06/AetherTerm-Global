function getMadridDateTimeParts(dateObj = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  const parts = formatter.formatToParts(dateObj);
  const read = (type) => parts.find((p) => p.type === type)?.value;
  const wd = read("weekday") || "Mon";
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    isWeekend: wd === "Sat" || wd === "Sun" || wd === "sáb." || wd === "dom.",
    hr: Number(read("hour") || 0),
    min: Number(read("minute") || 0),
    sec: Number(read("second") || 0)
  };
}

export function getMadridParts(dateObj = new Date()) {
  const { isWeekend, hr, min } = getMadridDateTimeParts(dateObj);
  return { isWeekend, hr, min };
}

export function computeSnapshotBucketIso(capturedAtDate, cadenceMode = "weekday_15m") {
  const local = getMadridDateTimeParts(capturedAtDate);
  const bucketHour = cadenceMode === "weekend_2h"
    ? Math.floor(local.hr / 2) * 2
    : local.hr;
  const bucketMinute = cadenceMode === "intraday_30m"
    ? Math.floor(local.min / 30) * 30
    : cadenceMode === "weekend_2h"
      ? 0
      : Math.floor(local.min / 15) * 15;

  // Conserva el offset real de este instante, incluso en la hora repetida de otoño.
  const localAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hr, local.min, local.sec);
  const capturedAtSecond = Math.floor(capturedAtDate.getTime() / 1000) * 1000;
  const offsetMs = localAsUtc - capturedAtSecond;
  const bucketAsUtc = Date.UTC(local.year, local.month - 1, local.day, bucketHour, bucketMinute, 0);
  return new Date(bucketAsUtc - offsetMs).toISOString();
}

const MARKET_SESSIONS = Object.freeze([
  Object.freeze({
    key: "BME",
    name: "Bolsa Madrid (BME)",
    tvPrefix: "BME:",
    timeZone: "Europe/Madrid",
    startMinutes: 9 * 60,
    endMinutes: 17 * 60 + 30
  }),
  Object.freeze({
    key: "XETRA",
    name: "XETRA / Fráncfort",
    tvPrefix: "XETR:",
    timeZone: "Europe/Berlin",
    startMinutes: 9 * 60,
    endMinutes: 17 * 60 + 30
  }),
  Object.freeze({
    key: "LSE",
    name: "Londres (LSE)",
    tvPrefix: "LSE:",
    timeZone: "Europe/London",
    startMinutes: 8 * 60,
    endMinutes: 16 * 60 + 30
  }),
  Object.freeze({
    key: "US",
    name: "Wall Street (NYSE/NASDAQ)",
    tvPrefix: "NYSE:",
    timeZone: "America/New_York",
    startMinutes: 9 * 60 + 30,
    endMinutes: 16 * 60
  })
]);

function formatClock(totalMinutes) {
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function getMarketSessionStatusNow(session, now = new Date()) {
  const timestamp = now instanceof Date
    ? now.getTime()
    : typeof now === "number"
      ? now
      : Date.parse(String(now || ""));
  if (!session || !Number.isFinite(timestamp) ||
      typeof session.timeZone !== "string" ||
      !Number.isInteger(session.startMinutes) ||
      !Number.isInteger(session.endMinutes) ||
      session.startMinutes < 0 ||
      session.endMinutes > 24 * 60 ||
      session.startMinutes >= session.endMinutes) {
    return {
      open: false,
      state: "error",
      label: "Hora/horario no disponible",
      localTime: null,
      timeZone: session?.timeZone || null
    };
  }

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: session.timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date(timestamp));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const hour = Number(values.hour);
    const minute = Number(values.minute);
    const weekday = String(values.weekday || "").toLowerCase();
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 ||
        !Number.isInteger(minute) || minute < 0 || minute > 59 ||
        !["sun", "mon", "tue", "wed", "thu", "fri", "sat"].includes(weekday)) {
      throw new Error("No se pudieron interpretar la hora y el día local del mercado.");
    }

    const localMinutes = hour * 60 + minute;
    const localTime = formatClock(localMinutes);
    const scheduleLabel = formatClock(session.startMinutes) + "–" +
      formatClock(session.endMinutes) + " (" + session.timeZone + ")";
    const weekend = weekday === "sun" || weekday === "sat";
    if (weekend) {
      return {
        open: false,
        state: "weekend",
        label: "Cerrado · fin de semana · " + localTime,
        localTime,
        scheduleLabel,
        timeZone: session.timeZone
      };
    }

    const open = localMinutes >= session.startMinutes &&
      localMinutes < session.endMinutes;
    return {
      open,
      state: open ? "regular_open" : "regular_closed",
      label: open
        ? "En horario habitual · " + localTime
        : "Fuera de horario habitual · " + scheduleLabel,
      localTime,
      scheduleLabel,
      timeZone: session.timeZone
    };
  } catch (error) {
    return {
      open: false,
      state: "error",
      label: "Hora local no disponible",
      localTime: null,
      timeZone: session.timeZone
    };
  }
}

export const marketSessions = MARKET_SESSIONS;

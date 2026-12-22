// Gedeeld door de app (browser, via <script>) en de planner (worker/tick.js, via require).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("luxon"));
  else root.BEWALL_SCHEDULE = factory(root.luxon);
})(typeof self !== "undefined" ? self : this, function (luxon) {
  const { DateTime } = luxon;
// Pure planningslogica: geen Firebase-afhankelijkheden, zodat ze makkelijk te testen is.

const DEFAULT_SETTINGS = {
  timezone: "Europe/Brussels",
  windowStart: "09:00", // vroegste melding
  windowEnd: "21:00", // laatste melding
  perDay: 1, // aantal bewalls per dag
  days: [1, 2, 3, 4, 5, 6, 7], // ISO-weekdagen (1 = maandag)
  startSeconds: 30, // duur van de allereerste wallsit
  stepSeconds: 5, // + zoveel seconden na elke bewall
  maxSeconds: 600, // plafond
};

// Standaard voor een lopersgroep: vaker, korter (de oefeningen zelf bepalen de dosis).
const RUNNER_DEFAULTS = { ...DEFAULT_SETTINGS, windowStart: "08:00", windowEnd: "21:00", perDay: 3 };

const BEWALL_WINDOW_MINUTES = 25;

function parseHM(hm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || ""));
  if (!m) throw new Error(`Ongeldig tijdstip: ${hm}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`Ongeldig tijdstip: ${hm}`);
  return h * 60 + min;
}

function int(v, lo, hi, name) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) {
    throw new Error(`${name} moet een geheel getal tussen ${lo} en ${hi} zijn`);
  }
  return n;
}

/** Valideert en normaliseert groepsinstellingen. Gooit een Error met Nederlandse uitleg. */
function normalizeSettings(input = {}) {
  const s = { ...DEFAULT_SETTINGS, ...input };
  const start = parseHM(s.windowStart);
  const end = parseHM(s.windowEnd);
  if (end - start < 30) throw new Error("Het venster moet minstens 30 minuten duren");
  if (!DateTime.local().setZone(s.timezone).isValid) throw new Error("Onbekende tijdzone");
  const days = Array.isArray(s.days) ? [...new Set(s.days.map(Number))].filter((d) => d >= 1 && d <= 7).sort() : [];
  if (days.length === 0) throw new Error("Kies minstens één dag");
  const out = {
    timezone: s.timezone,
    windowStart: s.windowStart,
    windowEnd: s.windowEnd,
    perDay: int(s.perDay, 1, 12, "Aantal per dag"),
    days,
    startSeconds: int(s.startSeconds, 5, 1800, "Startduur"),
    stepSeconds: int(s.stepSeconds, 0, 120, "Stapgrootte"),
    maxSeconds: int(s.maxSeconds, 5, 3600, "Maximumduur"),
  };
  if (out.maxSeconds < out.startSeconds) throw new Error("Maximumduur moet groter zijn dan de startduur");
  if ((end - start) / out.perDay < 15) throw new Error("Te veel bewalls voor dit venster");
  return out;
}

/** De tijdsblokken (slots) van één dag: het venster wordt in perDay gelijke stukken verdeeld. */
function slotsForDay(settings, day) {
  const start = parseHM(settings.windowStart);
  const end = parseHM(settings.windowEnd);
  // Werk met wandkloktijden zodat zomer-/wintertijd het venster niet verschuift.
  const at = (mins) => day.set({ hour: Math.floor(mins / 60), minute: mins % 60, second: 0, millisecond: 0 });
  const s = at(start).toMillis();
  const e = at(end).toMillis();
  const len = (e - s) / settings.perDay;
  const slots = [];
  for (let i = 0; i < settings.perDay; i++) {
    slots.push({
      start: DateTime.fromMillis(s + i * len, { zone: day.zone }),
      end: DateTime.fromMillis(s + (i + 1) * len, { zone: day.zone }),
    });
  }
  return slots;
}

/**
 * Kiest het volgende willekeurige bewall-tijdstip na `fromMs`.
 * Per slot valt er precies één bewall. Met skipCurrentSlot = true (na het afvuren)
 * wordt het slot waarin `fromMs` valt overgeslagen.
 * Geeft milliseconden (UTC) terug.
 */
function nextBewallTime(settings, fromMs, { skipCurrentSlot = false, random = Math.random } = {}) {
  const from = DateTime.fromMillis(fromMs, { zone: settings.timezone });
  for (let d = 0; d < 15; d++) {
    const day = from.plus({ days: d });
    if (!settings.days.includes(day.weekday)) continue;
    for (const slot of slotsForDay(settings, day)) {
      if (slot.end <= from) continue;
      if (skipCurrentSlot && slot.start <= from) continue;
      const lo = Math.max(slot.start.toMillis(), from.toMillis() + 60_000);
      const hi = slot.end.toMillis();
      if (hi - lo < 60_000) continue; // te weinig ruimte meer in dit slot
      return Math.floor(lo + random() * (hi - lo));
    }
  }
  throw new Error("Geen volgend tijdstip gevonden");
}

/** Duur na een bewall: oplopend met stepSeconds tot maxSeconds. */
function nextDuration(settings, current) {
  return Math.min(settings.maxSeconds, (current || settings.startSeconds) + settings.stepSeconds);
}

/** Kalenderdag (YYYY-MM-DD) in de tijdzone van de groep. */
function dayKey(ms, timezone = DEFAULT_SETTINGS.timezone) {
  return DateTime.fromMillis(ms, { zone: timezone }).toISODate();
}

/** Duur van de eerstvolgende bewall van een groep. */
function upcomingSeconds(g) {
  return g.bewallCount ? nextDuration(g.settings, g.currentSeconds) : g.currentSeconds;
}

  return {
  DEFAULT_SETTINGS,
  upcomingSeconds,
  RUNNER_DEFAULTS,
  BEWALL_WINDOW_MINUTES,
  normalizeSettings,
  nextBewallTime,
  nextDuration,
  dayKey,
  slotsForDay,
};
});

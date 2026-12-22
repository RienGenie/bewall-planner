// Oefeningen voor lopersgroepen: impact-tolerantie opbouwen (pezen, botten, voeten, enkels).
// Gedeeld door de app en de planner (worker/tick.js): er is maar één kopie.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BEWALL_EXERCISES = api;
})(typeof self !== "undefined" ? self : this, function () {
  const DAY = 86_400_000;
  const WEEK = 7 * DAY;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // mode "reps": je telt zelf, "Klaar" kan pas na een minimumtijd.
  // mode "timer": de app telt af.
  const EXERCISES = {
    calf: {
      name: "Kuitheffingen",
      emoji: "🦵",
      weight: 3,
      why: "Je kuiten vangen bij elke pas tot 6× je lichaamsgewicht op.",
      dose(w) {
        if (w < 3) return { pic: "calf", variant: "op twee benen", how: "Kom traag op je tenen (2 tellen) en zak nog trager terug (3 tellen).", sets: 2, reps: 15 + 3 * w, secPerRep: 5 };
        if (w < 6) return { pic: "calf1", variant: "op één been", how: "Hou je licht vast aan de muur. Traag omhoog, 3 tellen omlaag. Beide benen.", sets: 2, reps: 8 + 2 * (w - 3), perLeg: true, secPerRep: 5 };
        return { pic: "calfStep", variant: "op één been, van een trede", how: "Hiel zakt onder de trede, dan volledig omhoog. Traag. Beide benen.", sets: 2, reps: Math.min(20, 8 + 2 * (w - 6)), perLeg: true, secPerRep: 5 };
      },
    },
    tib: {
      name: "Tibialis-heffingen",
      emoji: "🦶",
      weight: 2,
      why: "Sterke scheenspieren helpen tegen scheenbeenklachten.",
      dose(w) {
        return { variant: "rug tegen de muur", how: "Hielen ±30 cm van de muur. Trek je tenen zo hoog mogelijk op en laat traag zakken.", sets: 2, reps: Math.min(35, 15 + 3 * w), secPerRep: 2.5 };
      },
    },
    balance: {
      name: "Op één been staan",
      emoji: "🧍",
      weight: 2,
      why: "Stabiele enkels: onmisbaar op zand en losse ondergrond.",
      dose(w) {
        const eyesClosed = w >= 4;
        const perLeg = eyesClosed ? Math.min(60, 20 + 10 * (w - 4)) : Math.min(60, 30 + 10 * w);
        return {
          mode: "timer",
          variant: eyesClosed ? "ogen dicht" : "ogen open",
          how: `Sta op één been met licht gebogen knie. Na ${perLeg} s hoor je een piep: wissel van been.`,
          seconds: perLeg * 2,
          switchAt: perLeg,
          label: `${perLeg} s per been`,
        };
      },
    },
    foot: {
      name: "Korte voet",
      emoji: "🦶",
      weight: 1,
      why: "Je voetboog is je eerste schokdemper.",
      dose(w) {
        return { variant: "blote voeten", how: "Trek je voetboog op zonder je tenen te krullen en hou 5 s vast. Daarna 3× je tenen wijd spreiden.", sets: 1, reps: Math.min(15, 6 + w), perLeg: true, secPerRep: 6 };
      },
    },
    pogo: {
      name: "Pogo-hops",
      emoji: "⚡",
      weight: 2,
      unlockWeek: 3,
      why: "Leert pezen en botten snel en veerkrachtig impact op te vangen.",
      dose(w) {
        return { variant: "op twee benen", how: "Kleine, snelle sprongetjes op de bal van je voeten, knieën bijna gestrekt, zo kort mogelijk grondcontact. Stop bij pijn in scheen of achillespees.", sets: 2, reps: Math.min(50, 15 + 5 * (w - 3)), secPerRep: 0.5 };
      },
    },
    jacks: {
      name: "Jumping jacks",
      emoji: "🤸",
      weight: 2,
      why: "Licht, ritmisch springen: went je kuiten en enkels aan impact en traint je coördinatie.",
      dose(w) {
        return { variant: "licht op je voorvoeten", how: "Spring met je benen wijd en klap je armen boven je hoofd, spring terug met je benen samen en armen naast je lichaam. Land zacht op je voorvoeten.", sets: 2, reps: Math.min(50, 20 + 5 * w), secPerRep: 1 };
      },
    },
    wallsit: {
      name: "Wallsit",
      emoji: "🧱",
      weight: 2,
      why: "Sterke dijspieren sparen je knieën, zeker bergaf.",
      dose(w) {
        const s = Math.min(180, 30 + 10 * w);
        return { mode: "timer", variant: "knieën 90°", how: "Rug plat tegen de muur, knieën boven je enkels.", seconds: s };
      },
    },
  };

  /** Week van iemands opbouw (0 = eerste week). Pauzes tellen niet mee. */
  function userWeek(score, profile, nowMs) {
    if (!score || !score.runnerSince) return 0;
    const since = typeof score.runnerSince === "number" ? score.runnerSince : score.runnerSince.toMillis();
    const p = profile || {};
    const pausedSince = p.pausedSince ? (typeof p.pausedSince === "number" ? p.pausedSince : p.pausedSince.toMillis()) : null;
    const paused = (p.pausedTotalMs || 0) - (score.pauseOffsetMs || 0) + (pausedSince ? nowMs - pausedSince : 0);
    return clamp(Math.floor((nowMs - since - paused) / WEEK) + (score.weekAdjust || 0), 0, 52);
  }

  /** De concrete opdracht voor één persoon. */
  function doseFor(id, week) {
    let ex = EXERCISES[id] || EXERCISES.wallsit;
    let realId = id in EXERCISES ? id : "wallsit";
    if (ex.unlockWeek && week < ex.unlockWeek) { ex = EXERCISES.calf; realId = "calf"; }
    const d = ex.dose(week);
    const mode = d.mode || "reps";
    let seconds, label;
    if (mode === "timer") {
      seconds = d.seconds;
      label = d.label || (seconds >= 120 && seconds % 60 === 0 ? `${seconds / 60} minuten` : `${seconds} seconden`);
    } else {
      const total = d.sets * d.reps * (d.perLeg ? 2 : 1);
      seconds = Math.max(10, Math.ceil(total * d.secPerRep * 0.6)); // minimumtijd vóór "Klaar"
      label = `${d.sets > 1 ? d.sets + " × " : ""}${d.reps}${d.perLeg ? " per been" : ""}`;
    }
    return { id: realId, pic: d.pic || realId, name: ex.name, emoji: ex.emoji, why: ex.why, variant: d.variant, how: d.how, mode, seconds, label, switchAt: d.switchAt || null, week };
  }

  /** Kiest de oefening voor een bewall van de groep (niet twee keer na elkaar dezelfde). */
  function pickExercise(settings, nowMs, lastId, random = Math.random) {
    const ids = Object.keys(EXERCISES).filter((id) => id !== lastId);
    const total = ids.reduce((s, id) => s + EXERCISES[id].weight, 0);
    let r = random() * total;
    for (const id of ids) { r -= EXERCISES[id].weight; if (r < 0) return id; }
    return ids[ids.length - 1];
  }

  return { EXERCISES, userWeek, doseFor, pickExercise, WEEK };
});

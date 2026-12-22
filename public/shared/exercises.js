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
          sides: ["Linkerbeen", "Rechterbeen"],
          label: `${perLeg} s per been`,
        };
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

    // ---- Enkel als losse oefening (bewall: false): de planner kiest ze nooit ----
    soleus: {
      name: "Soleus-heffingen",
      emoji: "🦵",
      bewall: false,
      why: "De diepe kuitspier (soleus) draagt bij het lopen het meeste gewicht.",
      dose(w) {
        return { variant: "knieën gebogen", how: "Buig je knieën licht en hou ze zo. Kom traag op je tenen en zak in 3 tellen terug. Hou je vast aan de muur.", sets: 2, reps: Math.min(30, 15 + 3 * w), secPerRep: 4 };
      },
    },
    lunge: {
      name: "Lunges",
      emoji: "🚶",
      bewall: false,
      why: "Kracht op één been en controle bergaf, zoals van een duin.",
      dose(w) {
        if (w < 3) return { variant: "achterwaarts", how: "Stap achteruit en zak tot je achterste knie bijna de grond raakt. Voorste knie boven je enkel. Afwisselend links en rechts.", sets: 2, reps: 8 + w, perLeg: true, secPerRep: 3 };
        if (w < 6) return { variant: "voorwaarts", how: "Stap voorwaarts en zak traag. Duw je terug naar de start. Afwisselend links en rechts.", sets: 2, reps: 10 + (w - 3), perLeg: true, secPerRep: 3 };
        return { variant: "met 2 tellen pauze onderaan", how: "Stap voorwaarts, zak en hou 2 tellen vast onderaan. Afwisselend links en rechts.", sets: 2, reps: Math.min(16, 10 + (w - 6)), perLeg: true, secPerRep: 5 };
      },
    },
    hipAbd: {
      name: "Been zijwaarts heffen",
      emoji: "🦩",
      bewall: false,
      why: "Sterke heupspieren houden je knie en bekken stabiel op losse ondergrond.",
      dose(w) {
        return { variant: "staand", how: "Sta rechtop, hou je licht vast. Hef je gestrekte been traag zijwaarts (tenen naar voren) en laat traag zakken. Niet overhellen.", sets: 2, reps: Math.min(20, 12 + 2 * w), perLeg: true, secPerRep: 2.5 };
      },
    },
    skater: {
      name: "Skater-hops",
      emoji: "⛸️",
      bewall: false,
      unlockWeek: 3,
      why: "Zijwaartse impact en stabiliteit, zoals op zand en ongelijke grond.",
      dose(w) {
        return { variant: "zijwaarts van been naar been", how: "Spring zijwaarts van je linker- naar je rechterbeen en land zacht en stil op één been. Elke landing telt.", sets: 2, reps: Math.min(30, 10 + 2 * (w - 3)), secPerRep: 1.5 };
      },
    },
    squatJump: {
      name: "Squat jumps",
      emoji: "🚀",
      bewall: false,
      unlockWeek: 2,
      why: "Explosieve kracht in je benen, en zacht leren landen.",
      dose(w) {
        return { variant: "zacht landen", how: "Zak in een halve squat en spring recht omhoog. Land zacht op je voorvoeten en zak meteen door in de squat.", sets: 2, reps: Math.min(20, 8 + 2 * (w - 2)), secPerRep: 2.5 };
      },
    },
    hop1: {
      name: "Hoppen op één been",
      emoji: "🐇",
      bewall: false,
      unlockWeek: 6,
      why: "De zwaarste impactstap: zo vangt elk been bij het lopen je gewicht op.",
      dose(w) {
        return { variant: "kleine sprongetjes", how: "Kleine, snelle sprongetjes op de bal van één voet, knie licht gebogen. Stop bij pijn in scheen, enkel of achillespees.", sets: 2, reps: Math.min(25, 10 + 2 * (w - 6)), perLeg: true, secPerRep: 0.7 };
      },
    },
    plank: {
      name: "Plank",
      emoji: "🪵",
      bewall: false,
      why: "Een sterke romp draagt dagenlang je rugzak.",
      dose(w) {
        const s = Math.min(120, 30 + 10 * w);
        return { mode: "timer", variant: "op je onderarmen", how: "Ellebogen onder je schouders, lichaam in een rechte lijn van hoofd tot hielen. Billen niet omhoog, rug niet hol.", seconds: s };
      },
    },
    sidePlank: {
      name: "Zijplank",
      emoji: "📐",
      bewall: false,
      why: "Je zijkant houdt je romp recht met een rugzak op ongelijke grond.",
      dose(w) {
        const per = Math.min(60, 20 + 5 * w);
        return { mode: "timer", variant: "op je onderarm", how: `Op je zij, elleboog onder je schouder, heupen omhoog in een rechte lijn. Na ${per} s hoor je een piep: wissel van kant.`, seconds: per * 2, switchAt: per, sides: ["Linkerkant", "Rechterkant"], label: `${per} s per kant` };
      },
    },
    bridge: {
      name: "Brug op één been",
      emoji: "🌉",
      bewall: false,
      why: "Bil- en hamstringkracht beschermt je knieën en onderrug.",
      dose(w) {
        return { variant: "op je rug", how: "Lig op je rug, één voet plat, ander been gestrekt omhoog. Duw je heupen omhoog tot een rechte lijn, 1 tel vasthouden, traag zakken.", sets: 2, reps: Math.min(20, 10 + 2 * w), perLeg: true, secPerRep: 3 };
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
    let seconds, label, sideLabel = null;
    if (mode === "timer") {
      seconds = d.seconds;
      label = d.label || (seconds >= 120 && seconds % 60 === 0 ? `${seconds / 60} minuten` : `${seconds} seconden`);
    } else {
      const total = d.sets * d.reps * (d.perLeg ? 2 : 1);
      seconds = Math.max(10, Math.ceil(total * d.secPerRep * 0.6)); // minimumtijd vóór "Klaar"
      sideLabel = `${d.sets > 1 ? d.sets + " × " : ""}${d.reps}`;
      label = `${sideLabel}${d.perLeg ? " per been" : ""}`;
    }
    return { id: realId, pic: d.pic || realId, name: ex.name, emoji: ex.emoji, why: ex.why, variant: d.variant, how: d.how, mode, seconds, label, switchAt: d.switchAt || null, week,
      sets: mode === "reps" ? d.sets || 1 : null, reps: mode === "reps" ? d.reps : null,
      // twee kanten: elk een eigen teller (timer) of een eigen "Klaar" (herhalingen)
      sides: d.sides || (d.perLeg ? ["Linkerbeen", "Rechterbeen"] : null), sideLabel: d.perLeg ? sideLabel : null };
  }

  /** Kiest de oefening voor een bewall van de groep (niet twee keer na elkaar dezelfde). */
  function pickExercise(settings, nowMs, lastId, random = Math.random) {
    const ids = Object.keys(EXERCISES).filter((id) => id !== lastId && EXERCISES[id].bewall !== false);
    const total = ids.reduce((s, id) => s + EXERCISES[id].weight, 0);
    let r = random() * total;
    for (const id of ids) { r -= EXERCISES[id].weight; if (r < 0) return id; }
    return ids[ids.length - 1];
  }

  return { EXERCISES, userWeek, doseFor, pickExercise, WEEK };
});

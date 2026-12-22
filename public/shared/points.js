// Gedeeld door de app (browser, via <script>) en de planner (worker/tick.js, via require).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("luxon"));
  else root.BEWALL_POINTS = factory(root.luxon);
})(typeof self !== "undefined" ? self : this, function (luxon) {
  const { DateTime } = luxon;
// Puntenregels. Pas de getallen hier aan om het spel anders af te stellen.

const POINTS = {
  base: 10, // elke afgeronde wallsit
  bewallTime: 10, // gestart binnen het bewall-venster van 25 minuten
  streakPerDay: 2, // streak-bonus per extra dag op rij (enkel bij de eerste wallsit van de dag)
  streakMax: 20, // plafond van de streak-bonus
  liveGroup: 10, // live groepswallsit met minstens 2 deelnemers afgerond
  fullGroup: 15, // iedereen van de groep heeft de bewall gedaan (voor elk lid)
  maxRewardedPerDay: 6, // daarna tellen extra wallsits nog wel, maar zonder punten
};

/**
 * Nieuwe streak-toestand na een afgeronde wallsit op `today`.
 * profile: { streak, lastDay } met lastDay = 'YYYY-MM-DD'
 */
function updateStreak(profile, today) {
  const last = profile.lastDay;
  if (last === today) return { streak: profile.streak || 1, firstOfDay: false };
  const yesterday = DateTime.fromISO(today).minus({ days: 1 }).toISODate();
  const streak = last === yesterday ? (profile.streak || 0) + 1 : 1;
  return { streak, firstOfDay: true };
}

/**
 * Berekent de punten voor één afgeronde wallsit.
 * ctx: { inBewallWindow, liveParticipants, what } (what = naam van de oefening, standaard "Wallsit")
 * Geeft { total, breakdown: [{label, points}], streak, firstOfDay } terug.
 */
function scoreWallsit(profile, today, ctx) {
  const { streak, firstOfDay } = updateStreak(profile, today);
  const rewardedToday = profile.rewardedDay === today ? profile.rewardedToday || 0 : 0;
  const breakdown = [];

  if (rewardedToday >= POINTS.maxRewardedPerDay) {
    return { total: 0, breakdown: [{ label: "Daglimiet bereikt", points: 0 }], streak, firstOfDay, rewardedToday };
  }

  breakdown.push({ label: `${ctx.what || "Wallsit"} afgerond`, points: POINTS.base });
  if (ctx.inBewallWindow) breakdown.push({ label: "Bewall time!", points: POINTS.bewallTime });
  if (firstOfDay && streak > 1) {
    breakdown.push({
      label: `Streak: ${streak} dagen op rij`,
      points: Math.min(POINTS.streakMax, (streak - 1) * POINTS.streakPerDay),
    });
  }
  if ((ctx.liveParticipants || 0) >= 2) breakdown.push({ label: "Live groepswallsit", points: POINTS.liveGroup });

  const total = breakdown.reduce((s, b) => s + b.points, 0);
  return { total, breakdown, streak, firstOfDay, rewardedToday: rewardedToday + 1 };
}

  return { POINTS, updateStreak, scoreWallsit };
});

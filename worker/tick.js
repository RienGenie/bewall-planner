// De planner van Bewall. Draait elke 5 minuten via GitHub Actions (.github/workflows/tick.yml)
// met een Firebase-serviceaccount. Per ronde:
//   1. groepen waarvan het willekeurige tijdstip voorbij is: bewall afvuren + pushmelding;
//   2. test-bewalls die de beheerder in de app startte: pushmelding nasturen;
//   3. nieuwe live lobby's: de andere leden een melding sturen;
//   4. afgelopen bewalls afsluiten: groepsbonus als iedereen meedeed.
// Lokaal draaien: FIREBASE_SERVICE_ACCOUNT='<json>' node worker/tick.js  (of GOOGLE_APPLICATION_CREDENTIALS)
const path = require("node:path");
const { initializeApp, cert, applicationDefault } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

const shared = (f) => require(path.join(__dirname, "..", "public", "shared", f));
const S = shared("schedule.js");
const EX = shared("exercises.js");
const { POINTS } = shared("points.js");

const SESSION_PUSH_MAX_AGE_MS = 15 * 60_000; // oudere lobby's krijgen geen melding meer
const FINALIZE_GRACE_MS = 5 * 60_000; // na het venster + de duur nog wat marge voor late afronders

let db;
let appUrl = process.env.APP_URL || "";

function init() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  const credential = json ? cert(JSON.parse(json)) : applicationDefault();
  const projectId = json ? JSON.parse(json).project_id : process.env.GCLOUD_PROJECT;
  initializeApp({ credential, projectId });
  if (!appUrl && projectId) appUrl = `https://${projectId}.web.app`;
  db = getFirestore();
}

/** Stuurt een webpush naar een lijst gebruikers en ruimt ongeldige tokens op. Geeft het aantal tokens terug. */
async function pushToUsers(uids, { title, body, link, tag }) {
  if (!uids.length) return 0;
  const profiles = await db.getAll(...uids.map((u) => db.collection("profiles").doc(u)));
  const paused = new Set(profiles.filter((p) => p.exists && p.data().pausedSince).map((p) => p.id));
  uids = uids.filter((u) => !paused.has(u));
  if (!uids.length) return 0;
  const snaps = await db.getAll(...uids.map((u) => db.collection("users").doc(u)));
  const owners = []; // [token, uid]
  for (const s of snaps) for (const t of (s.exists && s.data().fcmTokens) || []) owners.push([t, s.id]);
  if (!owners.length) return 0;
  for (let i = 0; i < owners.length; i += 500) {
    const chunk = owners.slice(i, i + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: chunk.map((c) => c[0]),
      data: { title, body, link: link || "/", tag: tag || "bewall" },
      webpush: {
        headers: { Urgency: "high", TTL: String(S.BEWALL_WINDOW_MINUTES * 60) },
        notification: {
          title,
          body,
          tag: tag || "bewall",
          renotify: true,
          requireInteraction: true,
          icon: "/icons/icon-192.png",
          badge: "/icons/badge-72.png",
        },
        ...(appUrl ? { fcmOptions: { link: appUrl + (link || "/") } } : {}),
      },
    });
    const dead = [];
    res.responses.forEach((r, idx) => {
      const code = r.error && r.error.code;
      if (["messaging/registration-token-not-registered", "messaging/invalid-argument", "messaging/invalid-registration-token"].includes(code)) {
        dead.push(chunk[idx]);
      }
    });
    await Promise.all(dead.map(([token, uid]) => db.collection("users").doc(uid).update({ fcmTokens: FieldValue.arrayRemove(token) })));
  }
  return owners.length;
}

function bewallMessage(g, groupId, seconds, exerciseId) {
  const ex = exerciseId && EX.EXERCISES[exerciseId];
  const mm = Math.floor(seconds / 60);
  const ss = String(seconds % 60).padStart(2, "0");
  return {
    title: ex ? `${ex.emoji} ${ex.name} — ${g.name}` : `🧱 BEWALL TIME — ${g.name}`,
    body: ex
      ? `Tijd voor je loperssnack. Start binnen ${S.BEWALL_WINDOW_MINUTES} minuten voor de bonus!`
      : `Wallsit van ${mm}:${ss}. Je hebt ${S.BEWALL_WINDOW_MINUTES} minuten voor de bonus!`,
    link: `/?group=${groupId}`,
    tag: `bewall-${groupId}`,
  };
}

/** 1. Vuurt een geplande bewall af (in een transactie, zodat twee rondes niet dubbel afvuren). */
async function fireBewall(groupRef, now) {
  const fired = await db.runTransaction(async (tx) => {
    const snap = await tx.get(groupRef);
    if (!snap.exists) return null;
    const g = snap.data();
    if (!g.memberIds || !g.memberIds.length) return null;
    if (!g.nextBewallAt || g.nextBewallAt.toMillis() > now) return null;

    const seconds = S.upcomingSeconds(g);
    const exerciseId = g.type === "runner" ? EX.pickExercise(g.settings, now, g.lastExerciseId) : null;
    const bewallRef = groupRef.collection("bewalls").doc();
    const openedAt = Timestamp.fromMillis(now);
    const closesAt = Timestamp.fromMillis(now + S.BEWALL_WINDOW_MINUTES * 60_000);
    tx.set(bewallRef, { openedAt, closesAt, seconds, exerciseId, completedBy: [], fullGroupAwarded: false, finalized: false });
    const update = {
      activeBewall: { id: bewallRef.id, openedAt, closesAt, seconds, exerciseId, notified: true },
      currentSeconds: seconds,
      bewallCount: (g.bewallCount || 0) + 1,
      nextBewallAt: Timestamp.fromMillis(S.nextBewallTime(g.settings, now, { skipCurrentSlot: true })),
    };
    if (exerciseId) update.lastExerciseId = exerciseId;
    tx.update(groupRef, update);
    return { g, seconds, exerciseId };
  });
  if (!fired) return false;
  await pushToUsers(fired.g.memberIds, bewallMessage(fired.g, groupRef.id, fired.seconds, fired.exerciseId));
  return true;
}

/** 2. Test-bewall uit de app: melding nasturen zolang het venster nog open is. */
async function notifyPendingBewall(groupRef, now) {
  const todo = await db.runTransaction(async (tx) => {
    const snap = await tx.get(groupRef);
    const g = snap.exists && snap.data();
    const b = g && g.activeBewall;
    if (!b || b.notified !== false) return null;
    tx.update(groupRef, { "activeBewall.notified": true });
    return b.closesAt.toMillis() > now ? { g, b } : null;
  });
  if (!todo) return false;
  await pushToUsers(todo.g.memberIds, bewallMessage(todo.g, groupRef.id, todo.b.seconds, todo.b.exerciseId));
  return true;
}

/** 3. Nieuwe live lobby: de andere leden verwittigen. */
async function notifySession(sessionRef, now) {
  const groupRef = sessionRef.parent.parent;
  const todo = await db.runTransaction(async (tx) => {
    const [sSnap, gSnap] = await Promise.all([tx.get(sessionRef), tx.get(groupRef)]);
    if (!sSnap.exists || sSnap.data().notified !== false) return null;
    tx.update(sessionRef, { notified: true });
    const s = sSnap.data();
    const fresh = s.createdAt && now - s.createdAt.toMillis() < SESSION_PUSH_MAX_AGE_MS;
    return s.status === "lobby" && fresh && gSnap.exists ? { s, g: gSnap.data() } : null;
  });
  if (!todo) return false;
  const { s, g } = todo;
  const name = (s.names && s.names[s.hostId]) || "Iemand";
  await pushToUsers(
    g.memberIds.filter((m) => !s.participants.includes(m)),
    {
      title: `🧱 ${name} start een live wallsit`,
      body: `Doe mee in ${g.name}! Tik om de lobby te openen.`,
      link: `/?group=${groupRef.id}&session=${sessionRef.id}`,
      tag: `live-${sessionRef.id}`,
    }
  );
  return true;
}

/** Klassementen (scores/{uid}) van deze leden in al hun groepen: punten tellen overal waar je lid bent. */
async function memberScores(tx, uids, groupId) {
  const groups = await Promise.all(uids.map((u) => tx.get(db.collection("groups").where("memberIds", "array-contains", u))));
  const refs = uids.flatMap((u, i) =>
    [...new Set([groupId, ...groups[i].docs.map((d) => d.id)])].map((id) => db.collection("groups").doc(id).collection("scores").doc(u)));
  return Promise.all(refs.map((r) => tx.get(r)));
}

/** 4. Afgelopen bewall afsluiten: deed iedereen (≥ 2 leden) mee, dan +15 voor elk lid. */
async function finalizeBewall(bewallRef, now) {
  const groupRef = bewallRef.parent.parent;
  return db.runTransaction(async (tx) => {
    const [bSnap, gSnap] = await Promise.all([tx.get(bewallRef), tx.get(groupRef)]);
    if (!bSnap.exists || bSnap.data().finalized) return false;
    const b = bSnap.data();
    if (b.closesAt.toMillis() + b.seconds * 1000 + FINALIZE_GRACE_MS > now) return false;
    const g = gSnap.exists ? gSnap.data() : { memberIds: [] };
    const done = new Set(b.completedBy || []);
    const everyone = g.memberIds.length >= 2 && g.memberIds.every((m) => done.has(m));
    const award = everyone && !b.fullGroupAwarded;
    // Eerst alles lezen (transactie), dan schrijven.
    const scores = award ? await memberScores(tx, g.memberIds, groupRef.id) : [];
    if (award) {
      const at = Timestamp.fromMillis(now);
      const breakdown = [{ label: "Hele groep deed mee!", points: POINTS.fullGroup }];
      // net als een afronding in de app: de bonus telt in elk klassement waar je in staat
      for (const sc of scores) if (sc.exists) tx.update(sc.ref, { points: FieldValue.increment(POINTS.fullGroup) });
      for (const uid of g.memberIds) {
        const pRef = db.collection("profiles").doc(uid);
        tx.set(pRef, { points: FieldValue.increment(POINTS.fullGroup) }, { merge: true });
        tx.set(pRef.collection("history").doc(), {
          at,
          groupId: groupRef.id,
          groupName: g.name,
          seconds: b.seconds,
          kind: "groupbonus",
          total: POINTS.fullGroup,
          breakdown,
        });
      }
    }
    tx.update(bewallRef, { finalized: true, ...(award ? { fullGroupAwarded: true } : {}) });
    return award;
  });
}

async function each(label, docs, fn) {
  let n = 0;
  for (const d of docs) {
    try {
      if (await fn(d.ref)) n++;
    } catch (e) {
      console.error(`${label} mislukt voor ${d.ref.path}:`, e);
      process.exitCode = 1;
    }
  }
  return n;
}

/** Eén ronde van de planner. */
async function tick(now = Date.now()) {
  const nowTs = Timestamp.fromMillis(now);
  const [due, pending, sessions, open] = await Promise.all([
    db.collection("groups").where("nextBewallAt", "<=", nowTs).orderBy("nextBewallAt").limit(200).get(),
    db.collection("groups").where("activeBewall.notified", "==", false).limit(200).get(),
    db.collectionGroup("sessions").where("notified", "==", false).limit(200).get(),
    db.collectionGroup("bewalls").where("finalized", "==", false).limit(500).get(),
  ]);
  const stats = {
    fired: await each("Bewall", due.docs, (r) => fireBewall(r, now)),
    notified: await each("Melding test-bewall", pending.docs, (r) => notifyPendingBewall(r, now)),
    sessions: await each("Melding live lobby", sessions.docs, (r) => notifySession(r, now)),
    groupBonus: await each("Afsluiten bewall", open.docs, (r) => finalizeBewall(r, now)),
  };
  return stats;
}

module.exports = { tick, init, _setDb: (d) => (db = d) };

if (require.main === module) {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    // Nog geen sleutel ingesteld: niets doen in plaats van elke 5 minuten te falen (en mails te sturen).
    console.warn("Geen FIREBASE_SERVICE_ACCOUNT ingesteld: ronde overgeslagen. Zie README.");
    process.exit(0);
  }
  init();
  tick()
    .then((stats) => console.log(new Date().toISOString(), JSON.stringify(stats)))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    });
}

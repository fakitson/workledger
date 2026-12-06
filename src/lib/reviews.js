/*
  Daily and weekly reviews: a few taps instead of an essay.

  Stored in settings.reviews = {
    daily:  { "YYYY-MM-DD": { mood, energy, mvp, tomorrow, word, doneAt } },
    weekly: { "<week start key>": { rating, win, priorities: [ids], doneAt } },
  }
  All helpers are pure; the with* ones return new settings objects.
*/
import { dayKey, fmtMin, hhmm, shiftKey, startMinuteOf, weekStartKey } from "./dates";
import { subjectIndex, subjectOf, subjectTotals } from "./subjects";

export const MOODS = [
  { v: 1, emoji: "😩", word: "rough" },
  { v: 2, emoji: "😕", word: "meh" },
  { v: 3, emoji: "🙂", word: "fine" },
  { v: 4, emoji: "😄", word: "good" },
  { v: 5, emoji: "🤩", word: "great" },
];

export const ENERGY = [
  { v: "drained", emoji: "🪫", word: "Drained" },
  { v: "ok", emoji: "🔋", word: "OK" },
  { v: "charged", emoji: "⚡", word: "Charged" },
];

const reviewsOf = (settings) => {
  const r = settings && typeof settings.reviews === "object" && settings.reviews ? settings.reviews : {};
  return { daily: r.daily && typeof r.daily === "object" ? r.daily : {}, weekly: r.weekly && typeof r.weekly === "object" ? r.weekly : {} };
};

export const getDaily = (settings, key) => reviewsOf(settings).daily[key] || null;
// Reviews saved before weeks moved to Monday are keyed by the Sunday before; read those too.
export const getWeekly = (settings, wsKey) => {
  const w = reviewsOf(settings).weekly;
  return w[wsKey] || w[shiftKey(wsKey, -1)] || null;
};

export function withDaily(settings, key, data) {
  const r = reviewsOf(settings);
  const daily = { ...r.daily };
  if (data == null) delete daily[key];
  else daily[key] = { ...data };
  return { ...(settings || {}), reviews: { ...r, daily } };
}

export function withWeekly(settings, wsKey, data) {
  const r = reviewsOf(settings);
  const weekly = { ...r.weekly };
  if (data == null) {
    delete weekly[wsKey];
    delete weekly[shiftKey(wsKey, -1)]; // and its pre-Monday-week copy, if any
  } else weekly[wsKey] = { ...data };
  return { ...(settings || {}), reviews: { ...r, weekly } };
}

/** Consecutive days with a daily review, ending today (or yesterday, if today isn't done yet). */
export function reviewStreak(settings, today) {
  const daily = reviewsOf(settings).daily;
  let k = today || dayKey(new Date());
  if (!daily[k]) k = shiftKey(k, -1);
  let n = 0;
  while (daily[k] && n < 3660) {
    n++;
    k = shiftKey(k, -1);
  }
  return n;
}

/* ---------------- facts ---------------- */

const endMinuteOf = (e) => {
  if (typeof e.endedAt === "number" && Number.isFinite(e.endedAt)) {
    const d = new Date(e.endedAt);
    return d.getHours() * 60 + d.getMinutes();
  }
  const s = startMinuteOf(e);
  return s == null ? null : s + (Number(e.minutes) || 0);
};

const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];
const seedOf = (s) => [...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0);

function periodFacts(entries, subjects, start, end) {
  const idx = subjectIndex(subjects);
  const list = entries.filter((e) => e.date >= start && e.date <= end && (Number(e.minutes) || 0) > 0);
  const totals = subjectTotals(list, subjects);
  const rows = Object.values(totals.by)
    .map((r) => ({ subject: r.subject, min: r.min, blocks: r.blocks }))
    .sort((a, b) => b.min - a.min);
  let longest = null;
  let first = null;
  let last = null;
  const moods = [];
  for (const e of list) {
    if (!longest || e.minutes > longest.minutes) longest = e;
    const s = startMinuteOf(e);
    const en = endMinuteOf(e);
    if (s != null && (first == null || s < first)) first = s;
    if (en != null && (last == null || en > last)) last = en;
    const m = Number(e.mood);
    if (m >= 1 && m <= 5) moods.push(m);
  }
  const studyRows = rows.filter((r) => r.subject.kind === "study");
  return {
    list,
    totals,
    study: totals.study,
    focus: totals.focus,
    blocks: totals.blocks,
    rows,
    subjectsTouched: rows.length,
    studySubjects: studyRows.length,
    topSubject: rows[0]?.subject || null,
    topStudy: studyRows[0]?.subject || null,
    longest: longest ? { entry: longest, minutes: longest.minutes, subject: subjectOf(idx, longest) } : null,
    firstStart: first,
    lastEnd: last == null ? null : Math.min(last, 24 * 60 - 1),
    lastEndRaw: last,
    moodAvg: moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : null,
  };
}

export function dayFacts(entries, subjects, key) {
  const f = periodFacts(entries || [], subjects || [], key, key);
  const fun = [];
  const seed = seedOf(key);
  if (f.blocks) {
    if (f.longest) fun.push(`Longest block: ${fmtMin(f.longest.minutes).replace(/^0h /, "")} of ${f.longest.subject.name}.`);
    if (f.studySubjects >= 3) fun.push(`You studied ${f.studySubjects} subjects today — ${pick(["juggler.", "full rotation.", "a little of everything."], seed)}`);
    else if (f.studySubjects === 1 && f.study >= 90) fun.push(`All-in on ${f.topStudy.name}. Deep dive.`);
    if (f.firstStart != null && f.firstStart < 9 * 60) fun.push(`Early bird: first block started ${hhmm(f.firstStart)}.`);
    if (f.lastEndRaw != null && f.lastEndRaw >= 22 * 60) fun.push(`Night owl: last block ended ${hhmm(f.lastEndRaw)}.`);
    if (f.blocks >= 4) fun.push(`${f.blocks} blocks today. ${pick(["Steady.", "Machine.", "Nice rhythm."], seed)}`);
    if (f.focus >= 360) fun.push(`${fmtMin(f.focus)} of focus. That's a proper shift.`);
    else if (f.study > 0 && f.study < 45) fun.push("Small day, still counts. Momentum is momentum.");
    if (f.focus > f.study && f.study > 0) fun.push(`${fmtMin(f.focus - f.study)} on other focus on top.`);
    if (f.moodAvg != null) fun.push(`Blocks felt ${MOODS[Math.round(f.moodAvg) - 1].word} on average ${MOODS[Math.round(f.moodAvg) - 1].emoji}`);
  }
  return { key, ...f, funFacts: fun.slice(0, 4) };
}

const DOW = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function weekFacts(entries, subjects, wsKey) {
  const ws = weekStartKey(wsKey);
  const we = shiftKey(ws, 6);
  const f = periodFacts(entries || [], subjects || [], ws, we);
  const prev = subjectTotals(entries || [], subjects || [], shiftKey(ws, -7), shiftKey(ws, -1));
  const days = [];
  for (let i = 0; i < 7; i++) {
    const k = shiftKey(ws, i);
    const t = subjectTotals(f.list, subjects || [], k, k);
    days.push({ key: k, dow: DOW[i], study: t.study, focus: t.focus, blocks: t.blocks });
  }
  const best = days.reduce((b, d) => (d.focus > (b?.focus || 0) ? d : b), null);
  const activeDays = days.filter((d) => d.focus > 0).length;
  const vsPrevPct = prev.study > 0 ? Math.round(((f.study - prev.study) / prev.study) * 100) : null;
  const vsPrevFocusPct = prev.focus > 0 ? Math.round(((f.focus - prev.focus) / prev.focus) * 100) : null;
  const topBlocks = [...f.list].sort((a, b) => b.minutes - a.minutes).slice(0, 5);

  const fun = [];
  const seed = seedOf(ws);
  if (f.blocks) {
    if (best) fun.push(`${best.dow} was your power day: ${fmtMin(best.focus)}.`);
    if (f.longest) fun.push(`Longest block: ${fmtMin(f.longest.minutes).replace(/^0h /, "")} of ${f.longest.subject.name}.`);
    if (vsPrevPct != null) {
      if (vsPrevPct >= 10) fun.push(`Study up ${vsPrevPct}% on last week. ${pick(["Climbing.", "Look at you.", "Trending up."], seed)}`);
      else if (vsPrevPct <= -10) fun.push(`Study down ${Math.abs(vsPrevPct)}% on last week — weeks breathe, that's fine.`);
      else fun.push("Right in line with last week. Consistent.");
    }
    if (activeDays >= 6) fun.push(`${activeDays} of 7 days on the board.`);
    else if (activeDays) fun.push(`${activeDays} active day${activeDays === 1 ? "" : "s"} this week.`);
    if (f.studySubjects >= 3) fun.push(`${f.studySubjects} subjects in the mix.`);
    if (f.topStudy) fun.push(`${f.topStudy.name} got the most love.`);
  }
  return { ws, we, ...f, days, best: best && best.focus > 0 ? best : null, activeDays, prevStudy: prev.study, prevFocus: prev.focus, vsPrevPct, vsPrevFocusPct, topBlocks, funFacts: fun.slice(0, 4) };
}

/** Average daily-review mood across a week, or null. */
export function weekReviewMood(settings, wsKey) {
  const daily = reviewsOf(settings).daily;
  const v = [];
  for (let i = 0; i < 7; i++) {
    const r = daily[shiftKey(wsKey, i)];
    if (r && r.mood >= 1 && r.mood <= 5) v.push(r.mood);
  }
  return v.length ? { avg: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : null;
}

/* ---------------- prompts ---------------- */

export function shouldPromptDaily(settings, entries, now = new Date()) {
  const d = new Date(now);
  if (d.getHours() < 18) return false;
  const k = dayKey(d);
  if (getDaily(settings, k)) return false;
  return (entries || []).some((e) => e.date === k && (Number(e.minutes) || 0) > 0);
}

export function shouldPromptWeekly(settings, now = new Date()) {
  const d = new Date(now);
  const dow = d.getDay();
  const inWindow = (dow === 5 && d.getHours() >= 17) || dow === 6 || dow === 0;
  if (!inWindow) return false;
  // Weeks run Monday to Sunday, so Friday evening to Sunday all wrap the current week.
  return !getWeekly(settings, weekStartKey(dayKey(d)));
}

/** Which week the weekly prompt is about (the current Monday–Sunday week). */
export function promptWeekKey(now = new Date()) {
  return weekStartKey(dayKey(new Date(now)));
}


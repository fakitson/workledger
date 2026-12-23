/*
  How this week's study goal is shared between subjects. Nobody sets this by
  hand: it follows from the weekly goal, the exams in the plan and the hours
  already logged.

  - Every subject with an exam ahead needs a number of hours (`hours` on the
    exam, default 20), minus what was logged since `hoursFrom` (default: four
    weeks before the exam).
  - Time after an earlier exam belongs to the later ones, so a subject with a
    late exam only asks for what won't fit there. Until the next exam, each day
    is shared in proportion to what is still needed.
  - With no exam ahead, the goal is shared evenly between the subjects studied
    in the last four weeks.

  The shares are worked out from what was logged before Monday, so they hold
  still during the week and catch up with reality at the start of the next one.
*/
import { daysBetween, shiftKey, weekStartKey } from "./dates";
import { dayTargetMin } from "./pace";
import { countdownLabel, isExam, upcoming } from "./plan";
import { subjectIndex, subjectOf, subjectTotals } from "./subjects";

export const DEFAULT_EXAM_HOURS = 20;
const LOOKBACK = 28;
const STEP = 15; // minutes; shares are rounded to this

const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);

/** Next exam per active study subject, on or after `from`: [{ id, date, need }] with need in minutes. */
function examNeeds(entries, subjects, plan, from) {
  const idx = subjectIndex(subjects);
  const next = {};
  for (const d of plan?.deadlines || []) {
    const s = idx[d.subject];
    if (!s || s.kind !== "study" || !s.active || d.done || !isExam(d) || d.date < from) continue;
    if (!next[s.id] || d.date < next[s.id].date) next[s.id] = d;
  }
  return Object.entries(next).map(([id, d]) => {
    const h = parseFloat(d.hours);
    const since = typeof d.hoursFrom === "string" ? d.hoursFrom : shiftKey(d.date, -LOOKBACK);
    const logged = since < from ? subjectTotals(entries, subjects, since, shiftKey(from, -1)).by[id]?.min || 0 : 0;
    return { id, date: d.date, need: Math.max(0, (h > 0 ? h : DEFAULT_EXAM_HOURS) * 60 - logged) };
  });
}

/** How to weigh the subjects on `day`: { id: weight }. */
function weightsOn(day, exams, plan) {
  const ahead = exams.filter((x) => x.date > day).sort((a, b) => a.date.localeCompare(b.date));
  if (!ahead.length) return null;
  const need = Object.fromEntries(ahead.map((x) => [x.id, x.need]));
  const dates = [...new Set(ahead.map((x) => x.date))];
  // from the last exam back to the first: what fits between two exams goes to the later ones
  for (let i = dates.length - 1; i > 0; i--) {
    let room = 0;
    for (let k = dates[i - 1]; k < dates[i]; k = shiftKey(k, 1)) room += dayTargetMin(k, plan);
    const later = ahead.filter((x) => x.date >= dates[i]);
    const sum = later.reduce((a, x) => a + need[x.id], 0);
    if (sum > 0) for (const x of later) need[x.id] *= Math.max(0, 1 - room / sum);
  }
  if (total(need) > 0) return need;
  const plain = Object.fromEntries(ahead.map((x) => [x.id, x.need]));
  return total(plain) > 0 ? plain : Object.fromEntries(ahead.map((x) => [x.id, 1]));
}

/** Rounded to STEP so that the parts still add up to the (rounded) whole. */
function roundShares(raw) {
  const rows = Object.entries(raw).map(([id, v]) => ({ id, v, n: Math.floor(v / STEP) }));
  let spare = Math.round(total(raw) / STEP) - rows.reduce((a, r) => a + r.n, 0);
  rows.sort((a, b) => b.v / STEP - b.n - (a.v / STEP - a.n));
  for (const r of rows) if (spare-- > 0) r.n++;
  return Object.fromEntries(rows.filter((r) => r.n > 0).map((r) => [r.id, r.n * STEP]));
}

/** Minutes per subject for the Mon–Sun week containing `today`: { subjectId: minutes }. */
export function weekSplit(entries, subjects, plan, today) {
  const ws = weekStartKey(today);
  const exams = examNeeds(entries || [], subjects, plan, ws);
  const recent = subjectTotals(entries || [], subjects, shiftKey(ws, -LOOKBACK), shiftKey(ws, 6)).by;
  const justSat = new Set((plan?.deadlines || []).filter((d) => isExam(d) && d.date >= shiftKey(ws, -LOOKBACK) && d.date <= shiftKey(ws, 6)).map((d) => d.subject));
  const evenly = Object.fromEntries(subjects.filter((s) => s.active && s.kind === "study" && recent[s.id]?.min > 0 && !justSat.has(s.id)).map((s) => [s.id, 1]));

  const out = {};
  for (let i = 0; i < 7; i++) {
    const day = shiftKey(ws, i);
    const min = dayTargetMin(day, plan);
    const w = weightsOn(day, exams, plan) || evenly;
    const sum = total(w);
    if (!min || !sum) continue;
    for (const [id, v] of Object.entries(w)) {
      const share = (min * v) / sum;
      out[id] = (out[id] || 0) + share;
      const x = exams.find((e) => e.id === id);
      if (x) x.need = Math.max(0, x.need - share);
    }
  }
  return roundShares(out);
}

/**
 * This week per study subject, in the user's subject order: every subject with
 * a share or with time logged. { subject, targetMin, doneMin, leftMin, paceMin, status }
 * status: "done" | "ahead" | "on" | "behind" | "extra" (no share this week).
 * extra = { subject, min } adds a running block's minutes.
 */
export function subjectWeek(entries, subjects, plan, today, extra = null) {
  const ws = weekStartKey(today);
  const split = weekSplit(entries, subjects, plan, today);
  const by = subjectTotals(entries || [], subjects, ws, shiftKey(ws, 6)).by;
  const frac = (daysBetween(ws, today) + 1) / 7;
  return subjects
    .filter((s) => s.kind === "study")
    .map((subject) => {
      const targetMin = split[subject.id] || 0;
      const doneMin = (by[subject.id]?.min || 0) + (extra?.subject === subject.id ? extra.min || 0 : 0);
      const paceMin = targetMin * frac;
      const tol = Math.max(20, targetMin * 0.08);
      const status = !targetMin ? "extra" : doneMin >= targetMin ? "done" : doneMin >= paceMin + tol ? "ahead" : doneMin < paceMin - tol ? "behind" : "on";
      return { subject, targetMin, doneMin, leftMin: Math.max(0, targetMin - doneMin), paceMin, status };
    })
    .filter((r) => r.targetMin > 0 || r.doneMin > 0);
}

/*
  What to study next: the active study subject with the most pressing reason —
  a close exam or deadline, falling behind its share of the week, or not touched for days.
  Returns { subject, reason, score } or null when nothing stands out.
*/
export function suggestNext(entries, subjects, plan, today) {
  const study = subjects.filter((s) => s.active && s.kind === "study");
  if (!study.length) return null;
  const lastDay = {};
  const todayMin = {};
  (entries || []).forEach((e) => {
    if (!lastDay[e.subject] || e.date > lastDay[e.subject]) lastDay[e.subject] = e.date;
    if (e.date === today) todayMin[e.subject] = (todayMin[e.subject] || 0) + (Number(e.minutes) || 0);
  });
  const soon = upcoming(plan, today, 14, { overdueDays: 0 }).filter((d) => isExam(d) || d.kind === "deadline");
  const targets = Object.fromEntries(subjectWeek(entries, subjects, plan, today).map((t) => [t.subject.id, t]));
  const fmt = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${Math.round(m % 60)}m` : ""}` : `${Math.round(m)}m`);

  let best = null;
  study.forEach((s) => {
    let score = 0;
    const why = [];
    const d = soon.find((x) => x.subject === s.id);
    if (d) {
      score += 100 / (d.daysLeft + 1);
      why.push(`${isExam(d) ? "exam" : d.title || "deadline"} ${countdownLabel(d.daysLeft)}`);
    }
    const t = targets[s.id];
    if (t && t.status === "behind") {
      const gap = t.paceMin - t.doneMin;
      score += gap / 10;
      why.push(`${fmt(gap)} behind for this week`);
    }
    const idle = lastDay[s.id] ? daysBetween(lastDay[s.id], today) : null;
    if (idle != null && idle >= 3) {
      score += idle * 2;
      why.push(`not touched for ${idle} days`);
    }
    score -= (todayMin[s.id] || 0) / 15;
    if (why.length && score > 4 && (!best || score > best.score)) best = { subject: s, reason: why.slice(0, 2).join(", "), score };
  });
  return best;
}

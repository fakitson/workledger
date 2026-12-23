/*
  Study pace against a weekly study-only target (plan.weeklyStudy, default 20 h).
  Only subjects of kind "study" count. Breaks (plan.breaks) lower the target for
  the days they cover: a week's target is the sum of its day targets, where a
  normal day is weekly/7 and a break day is break.hours/7 (0 = excluded).
  With plan.startDate set, days before it have no target and that first week's
  hours are spread over the days that remain.
*/
import { dayKey, daysBetween, dowMon, isValidKey, parseKey, shiftKey, weekStartKey } from "./dates";
import { subjectIndex, subjectOf } from "./subjects";
import { dayFraction } from "./insights";

export const DEFAULT_WEEKLY_STUDY = 20;

export const weeklyStudyOf = (plan) => (typeof plan?.weeklyStudy === "number" ? plan.weeklyStudy : DEFAULT_WEEKLY_STUDY);

/** The break covering `day`, or null. Overlaps resolve to the lowest target. */
export function breakOn(day, breaks) {
  let hit = null;
  for (const b of breaks || []) if (day >= b.from && day <= b.to && (!hit || b.hours < hit.hours)) hit = b;
  return hit;
}

const plainDayTarget = (day, plan) => {
  const b = breakOn(day, plan?.breaks);
  return ((b ? b.hours : weeklyStudyOf(plan)) * 60) / 7;
};

export const dayTargetMin = (day, plan) => {
  const start = plan?.startDate;
  if (start && day < start) return 0;
  const ws = start && weekStartKey(start);
  if (!start || weekStartKey(day) !== ws) return plainDayTarget(day, plan);
  let week = 0;
  for (let i = 0; i < 7; i++) week += plainDayTarget(shiftKey(ws, i), plan);
  return week / (7 - daysBetween(ws, start));
};

/** Study goal for a period from periodRange(): { target, expected } in minutes, or null when there is none. */
export function studyGoalFor(range, plan, now = new Date()) {
  if (range.kind === "all") return null;
  const today = dayKey(now);
  let target = 0,
    expected = 0;
  for (let k = range.start; k <= range.end; k = shiftKey(k, 1)) {
    const t = dayTargetMin(k, plan);
    target += t;
    if (k < today) expected += t;
    else if (k === today) expected += t * dayFraction(now);
  }
  return target > 0 ? { target, expected } : null;
}

/** First day that counts toward this year's total: 1 January, or the start date if that is later. */
export const yearStartKey = (today, plan) => {
  const jan1 = `${today.slice(0, 4)}-01-01`;
  return plan?.startDate > jan1 ? plan.startDate : jan1;
};

/** Blocks on or after the start date. Blocks without a valid date stay, so they can be repaired. */
export const sinceStart = (entries, startDate) => (startDate ? entries.filter((e) => !isValidKey(e.date) || e.date >= startDate) : entries);

export const studyEntries = (entries, subjects) => {
  const idx = subjectIndex(subjects);
  return entries.filter((e) => subjectOf(idx, e).kind === "study");
};

/** Study minutes per day: { "YYYY-MM-DD": min } */
export function studyByDay(entries, subjects) {
  const idx = subjectIndex(subjects);
  const out = {};
  for (const e of entries || []) {
    if (subjectOf(idx, e).kind !== "study") continue;
    out[e.date] = (out[e.date] || 0) + Math.max(0, Number(e.minutes) || 0);
  }
  return out;
}

const TOL = 30; // minutes either side of pace that still count as "on pace"

/**
 * This week (Mon–Sun) so far. liveMin = minutes of a running study block.
 * Returns { ws, days:[{key,done,target,isBreak,isToday,isPast}], target, done, left,
 *           expected, gap, remainingDays, perDay, todayDone, todayGoal, status, breaks }
 * todayGoal = what was left this morning, split evenly over the days left.
 */
export function weekPace(entries, subjects, plan, today, liveMin = 0, now = new Date()) {
  const by = studyByDay(entries, subjects);
  const ws = weekStartKey(today);
  const frac = dayFraction(now);
  const days = [];
  let target = 0,
    done = 0,
    expected = 0,
    remainingDays = 0;
  const breaks = new Map();
  for (let i = 0; i < 7; i++) {
    const key = shiftKey(ws, i);
    const t = dayTargetMin(key, plan);
    const b = breakOn(key, plan?.breaks);
    if (b) breaks.set(b.id, b);
    const d = (by[key] || 0) + (key === today ? liveMin : 0);
    target += t;
    done += d;
    if (key < today) expected += t;
    else if (key === today) expected += t * frac;
    if (key >= today && t > 0) remainingDays++;
    days.push({ key, done: d, target: t, isBreak: !!b, isToday: key === today, isPast: key < today });
  }
  const left = Math.max(0, target - done);
  const gap = done - expected;
  const status = target <= 0 ? "off" : done >= target ? "done" : gap >= TOL ? "ahead" : gap <= -TOL ? "behind" : "on";
  const todayRow = days.find((d) => d.isToday);
  const todayDone = todayRow?.done || 0;
  const todayGoal = todayRow?.target > 0 ? Math.max(0, target - (done - todayDone)) / remainingDays : 0;
  return { ws, days, todayDone, todayGoal, target, done, left, expected, gap, remainingDays, perDay: remainingDays ? left / remainingDays : left, status, breaks: [...breaks.values()] };
}

/**
 * Completed weeks before this one, starting at the first week with any study.
 * Each: { ws, study, weekday, weekend, target, hasBreak, hit }.
 */
export function pastWeeks(entries, subjects, plan, today) {
  const by = studyByDay(entries, subjects);
  const keys = Object.keys(by).filter((k) => by[k] > 0).sort();
  if (!keys.length) return [];
  const thisWs = weekStartKey(today);
  const out = [];
  for (let ws = weekStartKey(keys[0]); ws < thisWs; ws = shiftKey(ws, 7)) {
    let weekday = 0,
      weekend = 0,
      target = 0,
      hasBreak = ws < (plan?.startDate || ""); // the week of a fresh start is only partly counted
    for (let i = 0; i < 7; i++) {
      const k = shiftKey(ws, i);
      const m = by[k] || 0;
      if (i < 5) weekday += m;
      else weekend += m;
      target += dayTargetMin(k, plan);
      if (breakOn(k, plan?.breaks)) hasBreak = true;
    }
    const study = weekday + weekend;
    out.push({ ws, study, weekday, weekend, target, hasBreak, hit: target > 0 && study >= target - 0.5 });
  }
  return out;
}

/**
 * Averages over the last `n` NORMAL completed weeks (no break days).
 * { weeks, count, perWeek, weekdayPerDay, weekendPerDay, weekdayPerWeek, weekendPerWeek, hits, best }
 */
export function normalWeekAverages(entries, subjects, plan, today, n = 8) {
  const all = pastWeeks(entries, subjects, plan, today).filter((w) => !w.hasBreak);
  const weeks = n ? all.slice(-n) : all;
  const count = weeks.length;
  const sum = (f) => weeks.reduce((a, w) => a + f(w), 0);
  if (!count) return { weeks, count: 0, perWeek: 0, weekdayPerDay: 0, weekendPerDay: 0, weekdayPerWeek: 0, weekendPerWeek: 0, hits: 0, best: null };
  const wd = sum((w) => w.weekday) / count;
  const we = sum((w) => w.weekend) / count;
  return {
    weeks,
    count,
    perWeek: wd + we,
    weekdayPerWeek: wd,
    weekendPerWeek: we,
    weekdayPerDay: wd / 5,
    weekendPerDay: we / 2,
    hits: weeks.filter((w) => w.hit).length,
    best: weeks.reduce((b, w) => (!b || w.study > b.study ? w : b), null),
  };
}

/** Upcoming / current breaks (ending today or later), soonest first. */
export const upcomingBreaks = (plan, today) => (plan?.breaks || []).filter((b) => b.to >= today);

export const breakDays = (b) => daysBetween(b.from, b.to) + 1;

export const isWeekend = (key) => dowMon(parseKey(key)) >= 5;

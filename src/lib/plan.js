/*
  The study plan: upcoming deadlines/exams, weekly study targets and a short
  note. Lives in settings.plan. It is written both by the app (taps on Today)
  and from OUTSIDE the app (Claude, planning the week from the calendar, edits
  the Supabase jsonb directly), so this shape is a contract:

  settings.plan = {
    deadlines: [{
      id,              // any unique string; optional when hand-written (one is derived from title+date)
      title,           // "Stats midterm"
      subject,         // subject id ("statistics"), optional; a subject NAME also works
      date,            // "YYYY-MM-DD" (an ISO datetime is accepted; its time is used if `time` is absent)
      time,            // "HH:MM", optional
      kind,            // "exam" | "deadline" | "class" | "other", optional (default "deadline")
      done,            // bool, optional
    }],
    targets: { [subjectId]: weeklyHours },   // number of hours per week (Mon–Sun); 0 or missing = no target
    note: { text, from: "Claude", at: ISO string },  // optional; a short message shown on Today
    weeklyStudy: 20,                         // study-only target, hours per normal week (default 20 when missing)
    breaks: [{                               // holidays / trips: weeks with a lower (or no) study target
      id,                                    // optional when hand-written
      label,                                 // "Christmas recess", "Brazil trip"
      from, to,                              // "YYYY-MM-DD", both inclusive
      hours,                                 // weekly study target during the break; 0 = excluded entirely
      source,                                // optional, e.g. "calendar"
    }],
    startDate: "2026-12-23",                 // optional; blocks before this day are kept but never shown or counted
    updatedAt: ISO string,                   // optional; set by every in-app change
  }

  Tolerance: anything that can't be understood is ignored, never thrown on.
  Deadlines without a title or a valid date are dropped; unknown kinds become
  "other"; targets may be numbers or numeric strings (or an array of
  { subject, hours }); `note` may be a plain string. Extra fields on a deadline
  are kept as they are.
*/

import { daysBetween, isValidKey, shiftKey, weekStartKey } from "./dates";
import { subjectIndex, subjectTotals } from "./subjects";

export const KINDS = ["exam", "deadline", "class", "other"];

const KIND_ALIASES = [
  ["exam", /exam|test|midterm|final|quiz|tentamen|partial/i],
  ["deadline", /deadline|due|assignment|essay|report|submission|hand\s*-?in|paper|project/i],
  ["class", /class|lecture|seminar|tutorial|lab|workshop|session/i],
];

/** Exams by kind, or by a title that starts with "EXAM" when the kind was left vague. */
export const isExam = (d) => d.kind === "exam" || /^\s*exam\b/i.test(d.title);

const normKind = (k) => {
  if (KINDS.includes(k)) return k;
  if (typeof k !== "string" || !k.trim()) return k == null ? "deadline" : "other";
  for (const [id, re] of KIND_ALIASES) if (re.test(k)) return id;
  return "other";
};

const normTime = (t) => {
  const m = /^(\d{1,2})[:.h](\d{2})/.exec(String(t ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]),
    mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
};

// "2026-12-05", "2026-12-05T14:00:00Z", "2026-12-5" -> { date, time }
const normDate = (d) => {
  const s = String(d ?? "").trim();
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}:\d{2}))?/.exec(s);
  if (!m) return null;
  const key = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  if (!isValidKey(key)) return null;
  // reject rollovers like 2026-02-31
  const back = new Date(key + "T12:00:00");
  if (back.getDate() !== Number(m[3])) return null;
  return { date: key, time: m[4] ? normTime(m[4]) : null };
};

const hashId = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return "dl-" + (h >>> 0).toString(36);
};

const resolveSubject = (v, subjects) => {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  if (!subjects || !subjects.length) return s || null;
  if (subjects.some((x) => x.id === s)) return s;
  const low = s.toLowerCase();
  const byName = subjects.find((x) => x.name.toLowerCase() === low) || subjects.find((x) => x.id.toLowerCase() === low);
  return byName ? byName.id : s; // unknown ids are kept (shown uncoloured)
};

const roundHalf = (h) => Math.round(h * 2) / 2;

const normHours = (v) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, roundHalf(n));
};

const normNote = (n) => {
  if (typeof n === "string") return n.trim() ? { text: n.trim() } : null;
  if (!n || typeof n !== "object") return null;
  const text = typeof n.text === "string" ? n.text.trim() : typeof n.message === "string" ? n.message.trim() : "";
  if (!text) return null;
  const out = { text };
  if (typeof n.from === "string" && n.from.trim()) out.from = n.from.trim();
  if (typeof n.at === "string" && !Number.isNaN(Date.parse(n.at))) out.at = n.at;
  return out;
};

function normBreaks(list) {
  const out = [];
  const seen = new Set();
  for (const b of list) {
    if (!b || typeof b !== "object") continue;
    let from = normDate(b.from ?? b.start)?.date;
    let to = normDate(b.to ?? b.end ?? b.from ?? b.start)?.date;
    if (!from || !to) continue;
    if (to < from) [from, to] = [to, from];
    const label = String(b.label ?? b.title ?? b.name ?? "").trim() || "Break";
    const h = parseFloat(String(b.hours ?? 0).replace(",", "."));
    let id = b.id != null && String(b.id).trim() ? String(b.id).trim() : hashId(`brk|${label}|${from}`);
    while (seen.has(id)) id += "-2";
    seen.add(id);
    const row = { id, label, from, to, hours: Number.isFinite(h) && h > 0 ? Math.min(100, roundHalf(h)) : 0 };
    if (typeof b.source === "string" && b.source) row.source = b.source;
    out.push(row);
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

export const EMPTY_PLAN = { deadlines: [], targets: {} };

/**
 * The plan in settings, normalized and safe to render. Never throws.
 * Pass `subjects` to resolve subject names ("Statistics") to ids.
 */
export function planFrom(settings, subjects = null) {
  let raw = settings?.plan;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { deadlines: [], targets: {} };

  const seen = new Set();
  const deadlines = [];
  for (const d of Array.isArray(raw.deadlines) ? raw.deadlines : []) {
    if (!d || typeof d !== "object") continue;
    const title = String(d.title ?? d.name ?? "").trim();
    const when = normDate(d.date ?? d.due);
    if (!title || !when) continue;
    const time = normTime(d.time) || when.time;
    let id = d.id != null && String(d.id).trim() ? String(d.id).trim() : hashId(`${title}|${when.date}`);
    while (seen.has(id)) id += "-2";
    seen.add(id);
    const { id: _i, title: _t, name: _n, date: _d, due: _du, time: _ti, kind: _k, done: _dn, subject: _s, ...extra } = d;
    const row = { ...extra, id, title, date: when.date, kind: normKind(d.kind ?? d.type), done: d.done === true || d.done === "true" };
    if (time) row.time = time;
    const subj = resolveSubject(d.subject, subjects);
    if (subj) row.subject = subj;
    deadlines.push(row);
  }

  const targets = {};
  if (Array.isArray(raw.targets)) {
    for (const t of raw.targets) {
      if (!t || typeof t !== "object") continue;
      const id = resolveSubject(t.subject ?? t.id, subjects);
      const h = normHours(t.hours ?? t.weeklyHours ?? t.target);
      if (id && h) targets[id] = h;
    }
  } else if (raw.targets && typeof raw.targets === "object") {
    for (const [k, v] of Object.entries(raw.targets)) {
      const id = resolveSubject(k, subjects);
      const h = normHours(v && typeof v === "object" ? v.hours : v);
      if (id && h) targets[id] = h;
    }
  }

  const plan = { deadlines, targets };
  const ws = parseFloat(String(raw.weeklyStudy ?? "").replace(",", "."));
  if (Number.isFinite(ws) && ws >= 0) plan.weeklyStudy = Math.min(100, roundHalf(ws));
  if (Array.isArray(raw.breaks)) plan.breaks = normBreaks(raw.breaks);
  const start = normDate(raw.startDate)?.date;
  if (start) plan.startDate = start;
  const note = normNote(raw.note);
  if (note) plan.note = note;
  if (typeof raw.updatedAt === "string") plan.updatedAt = raw.updatedAt;
  return plan;
}

export const isPlanEmpty = (plan) => !plan.deadlines.length && !Object.keys(plan.targets).length && !plan.note;

/** Immutable update: fn(plan) -> plan. Returns new settings with plan.updatedAt set. */
export function withPlan(settings, fn, subjects = null) {
  const cur = planFrom(settings, subjects);
  const next = fn(cur) || cur;
  return { ...(settings || {}), plan: { ...next, updatedAt: new Date().toISOString() } };
}

/**
 * Deadlines from `today` to today+days, sorted by date then time, each with
 * `daysLeft`. Undone ones up to `overdueDays` in the past are included too
 * (negative daysLeft). Done ones (incl. recent past) only with includeDone.
 */
export function upcoming(plan, today, days = 21, { includeDone = false, overdueDays = 3 } = {}) {
  const end = shiftKey(today, days);
  const from = shiftKey(today, -overdueDays);
  return (plan?.deadlines || [])
    .filter((d) => d.date <= end && d.date >= from && (d.date >= today || !d.done || includeDone) && (includeDone || !d.done))
    .map((d) => ({ ...d, daysLeft: daysBetween(today, d.date) }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99") || a.title.localeCompare(b.title));
}

export function addDeadline(plan, d) {
  const title = String(d?.title || "").trim();
  const when = normDate(d?.date);
  if (!title || !when) return plan;
  const id = d.id || `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const row = { id, title, date: when.date, kind: normKind(d.kind), done: !!d.done };
  const time = normTime(d.time) || when.time;
  if (time) row.time = time;
  if (d.subject) row.subject = d.subject;
  return { ...plan, deadlines: [...plan.deadlines, row] };
}

/** Replace fields of one deadline (title, date, subject, kind, time). */
export function updateDeadline(plan, id, patch) {
  return {
    ...plan,
    deadlines: plan.deadlines.map((d) => {
      if (d.id !== id) return d;
      const n = { ...d, ...patch };
      const when = normDate(n.date);
      if (!String(n.title || "").trim() || !when) return d;
      n.title = String(n.title).trim();
      n.date = when.date;
      n.kind = normKind(n.kind);
      const t = normTime(n.time);
      if (t) n.time = t;
      else delete n.time;
      if (!n.subject) delete n.subject;
      return n;
    }),
  };
}

export const toggleDone = (plan, id) => ({ ...plan, deadlines: plan.deadlines.map((d) => (d.id === id ? { ...d, done: !d.done } : d)) });

export const removeDeadline = (plan, id) => ({ ...plan, deadlines: plan.deadlines.filter((d) => d.id !== id) });

/** Weekly hours for a subject; 0 (or less) removes the target. Rounded to 0.5 h. */
export function setTarget(plan, subjectId, hours) {
  const targets = { ...plan.targets };
  const h = normHours(hours);
  if (h) targets[subjectId] = h;
  else delete targets[subjectId];
  return { ...plan, targets };
}

export const clearNote = (plan) => {
  const { note: _n, ...rest } = plan;
  return rest;
};

const FALLBACK = (id) => ({ id, name: id, kind: "study", color: "#6E7F74", active: false });

/**
 * Progress on this week's (Mon–Sun) targets, one row per subject with a target:
 * { subject, targetMin, doneMin, pct, paceMin, leftMin, daysLeft, perDayMin, status }
 * paceMin = target × (days Mon..today)/7. status: "done" | "ahead" | "on" | "behind".
 * opts.extra = { subject, min } adds a running block's minutes.
 */
export function targetProgress(entries, subjects, plan, today, opts = {}) {
  const ids = Object.keys(plan?.targets || {});
  if (!ids.length) return [];
  const ws = weekStartKey(today);
  const totals = subjectTotals(entries || [], subjects, ws, shiftKey(ws, 6));
  const idx = subjectIndex(subjects);
  const dayNo = daysBetween(ws, today) + 1; // 1 (Mon) .. 7 (Sun)
  const frac = dayNo / 7;
  const order = (id) => {
    const i = subjects.findIndex((s) => s.id === id);
    const s = idx[id];
    return (s && s.kind !== "study" ? 1000 : 0) + (i < 0 ? 999 : i);
  };
  return ids
    .sort((a, b) => order(a) - order(b))
    .map((id) => {
      const subject = idx[id] || FALLBACK(id);
      const targetMin = plan.targets[id] * 60;
      const doneMin = (totals.by[id]?.min || 0) + (opts.extra && opts.extra.subject === id ? opts.extra.min || 0 : 0);
      const paceMin = targetMin * frac;
      const tol = Math.max(20, targetMin * 0.08);
      const status = doneMin >= targetMin ? "done" : doneMin >= paceMin + tol ? "ahead" : doneMin < paceMin - tol ? "behind" : "on";
      const leftMin = Math.max(0, targetMin - doneMin);
      const daysLeft = 8 - dayNo; // today included
      return {
        subject,
        targetMin,
        doneMin,
        pct: targetMin ? Math.round((doneMin / targetMin) * 100) : 0,
        paceMin,
        leftMin,
        daysLeft,
        perDayMin: leftMin / daysLeft,
        status,
      };
    });
}

/** "today", "tomorrow", "in 5 days", "in 2 wks"; past: "yesterday", "3 days ago". */
export function countdownLabel(daysLeft) {
  const n = Math.round(Number(daysLeft) || 0);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n < 0) return `${-n} days ago`;
  if (n < 14) return `in ${n} days`;
  return `in ${Math.round(n / 7)} wks`;
}

/*
  What to study next: the active study subject with the most pressing reason —
  a close exam or deadline, falling behind this week's target, or not touched for days.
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
  const targets = Object.fromEntries(targetProgress(entries, subjects, plan, today).map((t) => [t.subject.id, t]));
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
      why.push(`${fmt(gap)} behind this week's target`);
    }
    const idle = lastDay[s.id] ? daysBetween(lastDay[s.id], today) : null;
    if (idle != null && idle >= 3) {
      score += idle * 2;
      why.push(`not touched for ${idle} days`);
    }
    score -= (todayMin[s.id] || 0) / 15;
    if (why.length && score > 4 && (!best || score > best.score)) best = { subject: s, reason: why.slice(0, 2).join(" · "), score };
  });
  return best;
}

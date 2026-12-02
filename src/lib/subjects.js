// Subjects: what kind of focus a block was.
//
// Every entry carries `subject` (an id below). `project` stays as the
// free-text topic ("Week 4 stats videos"), so older readers of the data keep
// working. Entries saved before subjects existed get one inferred from their
// topic the first time the app loads them.
//
// kind "study" counts toward study time; every subject counts toward total
// focus time. Archived subjects (active: false) keep their history and totals
// but leave the quick picker.

// The list Workledger started with (its first user's courses). Ledgers that
// already had blocks before subjects were configurable get it saved into
// their settings; new users pick their own during onboarding.
export const STARTER_SUBJECTS = [
  { id: "statistics", name: "Statistics", kind: "study", color: "#2B4A7A", active: true },
  { id: "data-analytics", name: "Data Analytics", kind: "study", color: "#2F6B33", active: true },
  { id: "org-behaviour", name: "Organisational Behaviour", kind: "study", color: "#7B3F6E", active: true },
  { id: "other-study", name: "Other study", kind: "study", color: "#5E6F65", active: true },
  { id: "kickoff", name: "Kickoff Ventures", kind: "focus", color: "#8A6D1F", active: true },
  { id: "embassy", name: "Italian Embassy", kind: "focus", color: "#9C4A2A", active: true },
  { id: "other-focus", name: "Other focus", kind: "focus", color: "#6E7F74", active: true },
  // past courses and one-off focus, kept for history
  { id: "microeconomics", name: "Microeconomics", kind: "study", color: "#4F6D8F", active: false },
  { id: "thermodynamics", name: "Thermodynamics", kind: "study", color: "#7A6A4F", active: false },
  { id: "applications", name: "Job applications", kind: "focus", color: "#80705E", active: false },
];

// What a brand-new ledger shows before onboarding: just the two catch-alls.
export const DEFAULT_SUBJECTS = [
  { id: "other-study", name: "Other study", kind: "study", color: "#5E6F65", active: true },
  { id: "other-focus", name: "Other focus", kind: "focus", color: "#6E7F74", active: true },
];

export const STUDY_FALLBACK = "other-study";
export const FOCUS_FALLBACK = "other-focus";

// Most specific first: "Italian embassy status" must not land in Statistics.
const RULES = [
  ["kickoff", /kick\s*-?\s*off/i],
  ["embassy", /embass|italian|consol/i],
  ["org-behaviour", /\borg\b|organi[sz]ational/i],
  ["data-analytics", /data\s*analytic|data\s*vi[sz]/i],
  ["microeconomics", /micro\s*econ/i],
  ["thermodynamics", /thermo/i],
  ["statistics", /stat|t-?exercise|texercise|interactive\s+instruction|men?ti?c?meter|metimeter|\bT\d+\b|\bANS\b/i],
  ["applications", /application|\baon\b|cover\s+letter|\bcv\b/i],
];

/** Best guess at a subject id from a free-text topic. */
export function inferSubject(...texts) {
  for (const t of texts) for (const [id, re] of RULES) if (re.test(String(t || ""))) return id;
  return FOCUS_FALLBACK;
}

/** The subject list in use: saved settings merged over the defaults. */
export function subjectsFrom(settings) {
  const saved = Array.isArray(settings?.subjects) ? settings.subjects.filter((s) => s && s.id && s.name) : null;
  if (!saved || !saved.length) return DEFAULT_SUBJECTS;
  const ids = new Set(saved.map((s) => s.id));
  // the two catch-alls always exist (archived if the user removed them)
  return [...saved, ...DEFAULT_SUBJECTS.filter((d) => !ids.has(d.id)).map((d) => ({ ...d, active: false }))];
}

export function subjectIndex(subjects) {
  const m = {};
  subjects.forEach((s) => (m[s.id] = s));
  return m;
}

const UNKNOWN = { id: "?", name: "Unsorted", kind: "focus", color: "#6E7F74", active: false };
export const subjectOf = (idx, e) => idx[e.subject] || { ...UNKNOWN, id: e.subject || "?" };

/** Fill in `subject` on entries that lack one. Returns the same array when nothing changed. */
export function withSubjects(entries) {
  if (!entries.some((e) => !e.subject)) return entries;
  return entries.map((e) => (e.subject ? e : { ...e, subject: inferSubject(e.project, e.output) }));
}

/**
 * Totals per subject, plus study and focus totals, for entries in [start, end].
 * Pass start/end as null for all time.
 */
export function subjectTotals(entries, subjects, start = null, end = null) {
  const idx = subjectIndex(subjects);
  const by = {};
  let study = 0,
    focus = 0,
    blocks = 0;
  for (const e of entries) {
    if (start && e.date < start) continue;
    if (end && e.date > end) continue;
    const m = Math.max(0, Number(e.minutes) || 0);
    const s = subjectOf(idx, e);
    const row = (by[s.id] = by[s.id] || { subject: s, min: 0, blocks: 0 });
    row.min += m;
    row.blocks++;
    focus += m;
    blocks++;
    if (s.kind === "study") study += m;
  }
  return { by, study, focus, other: focus - study, blocks };
}

const PALETTE = ["#2B4A7A", "#2F6B33", "#7B3F6E", "#8A6D1F", "#9C4A2A", "#1F6F78", "#5B4B8A", "#6B6B2A", "#A0522D", "#3F6F5A"];

/** A new subject with a unique id and the next unused palette colour. */
export function newSubject(name, kind, subjects) {
  const n = String(name || "").trim();
  const base =
    n
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "subject";
  const taken = new Set(subjects.map((s) => s.id));
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  const used = new Set(subjects.filter((s) => s.active).map((s) => s.color));
  const color = PALETTE.find((c) => !used.has(c)) || PALETTE[subjects.length % PALETTE.length];
  return { id, name: n, kind: kind === "study" ? "study" : "focus", color, active: true };
}

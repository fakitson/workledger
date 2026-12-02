/* One row per block, for Excel / Google Sheets. Quotes every text field; minutes and hours are numbers. */
const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export function entriesCsv(entries, subjects) {
  const byId = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const head = ["date", "start", "minutes", "hours", "subject", "kind", "topic", "note", "mood", "sprint", "proof"];
  const rows = [...entries]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startedAt || 0) - (b.startedAt || 0))
    .map((e) => {
      const s = byId[e.subject];
      const min = Number(e.minutes) || 0;
      return [
        q(e.date),
        q(e.started && e.started !== "—" ? e.started : ""),
        min,
        (min / 60).toFixed(2),
        q(s?.name || e.subject || ""),
        q(s ? (s.kind === "study" ? "study" : "other focus") : ""),
        q(e.project && e.project !== s?.name ? e.project : ""),
        q(e.output),
        typeof e.mood === "number" ? e.mood : "",
        e.mode === "focus" ? "yes" : "",
        q(e.evidence),
      ].join(",");
    });
  // BOM so Excel opens accented names correctly
  return "﻿" + [head.join(","), ...rows].join("\r\n");
}

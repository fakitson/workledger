import React, { useMemo, useState } from "react";
import { C, DISP, h2, label, linkBtn, note } from "../theme";
import { fmtDay, fmtMin, shiftKey, todayKey, weekStartKey } from "../lib/dates";

const WEEKS = 26;
const LEVELS = [0, 0.25, 0.45, 0.7, 1];

/* Half a year at a glance: one square per day, darker = more time. Tap a day to open it. */
export default function Heatmap({ entries, subjects, go }) {
  const [studyOnly, setStudyOnly] = useState(true);
  const today = todayKey();
  const { weeks, max, activeDays, total } = useMemo(() => {
    const study = new Set(subjects.filter((s) => s.kind === "study").map((s) => s.id));
    const per = {};
    entries.forEach((e) => {
      if (studyOnly && !study.has(e.subject)) return;
      per[e.date] = (per[e.date] || 0) + (Number(e.minutes) || 0);
    });
    const start = shiftKey(weekStartKey(today), -7 * (WEEKS - 1));
    const weeks = [];
    let max = 0,
      activeDays = 0,
      total = 0;
    for (let w = 0; w < WEEKS; w++) {
      const days = [];
      for (let d = 0; d < 7; d++) {
        const k = shiftKey(start, w * 7 + d);
        const min = k > today ? null : per[k] || 0;
        if (min) {
          max = Math.max(max, min);
          activeDays++;
          total += min;
        }
        days.push({ k, min });
      }
      weeks.push(days);
    }
    return { weeks, max, activeDays, total };
  }, [entries, subjects, studyOnly, today]);

  // fixed steps so a cell means the same thing month to month: <30m, <1h30, <3h, more
  const level = (m) => (!m ? 0 : m < 30 ? 1 : m < 90 ? 2 : m < 180 ? 3 : 4);
  const color = studyOnly ? C.stamp : C.forest;

  return (
    <div data-testid="heatmap" style={{ padding: "16px 20px 6px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ ...h2, fontSize: 16 }}>LAST 6 MONTHS</div>
        <button data-testid="heatmap-toggle" style={{ ...linkBtn, color }} onClick={() => setStudyOnly((x) => !x)}>
          {studyOnly ? "study only · show all focus" : "all focus · show study only"}
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${WEEKS}, 1fr)`, gap: 2, maxWidth: 640 }}>
        {weeks.map((days, w) => (
          <div key={w} style={{ display: "grid", gridTemplateRows: "repeat(7, 1fr)", gap: 2 }}>
            {days.map(({ k, min }) => (
              <button
                key={k}
                data-testid={`heat-${k}`}
                data-level={min == null ? "" : level(min)}
                title={min == null ? "" : `${fmtDay(k)}: ${min ? fmtMin(min) : "nothing"}`}
                disabled={min == null}
                onClick={() => go(`/insights/day/${k}`)}
                style={{
                  aspectRatio: "1",
                  padding: 0,
                  border: k === today ? `1.5px solid ${C.ink}` : "none",
                  cursor: min == null ? "default" : "pointer",
                  background: min == null ? "transparent" : min ? color : C.paperDeep,
                  opacity: min ? 0.25 + LEVELS[level(min)] * 0.75 : 1,
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
        <span style={note}>
          {activeDays} day{activeDays === 1 ? "" : "s"} with {studyOnly ? "study" : "focus"} · {fmtMin(total)}
          {max ? ` · best day ${fmtMin(max)}` : ""}
        </span>
        <span style={{ ...label, display: "inline-flex", gap: 3, alignItems: "center" }}>
          less
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} style={{ width: 9, height: 9, background: l ? color : C.paperDeep, opacity: l ? 0.25 + LEVELS[l] * 0.75 : 1 }} />
          ))}
          more
        </span>
      </div>
    </div>
  );
}

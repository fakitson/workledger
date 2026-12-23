import React, { useMemo, useState } from "react";
import { C, h2, linkBtn, note } from "../theme";
import { dur, parseKey, todayKey } from "../lib/dates";
import { planFrom } from "../lib/plan";
import { normalWeekAverages, weeklyStudyOf } from "../lib/pace";
import { Stat } from "./Charts";

const shortDate = (k) => parseKey(k).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/* The honest average of a normal week: finished weeks without a holiday, weekdays against weekends. */
export default function NormalWeek({ entries, subjects, settings }) {
  const today = todayKey();
  const plan = useMemo(() => planFrom(settings, subjects), [settings, subjects]);
  const avg = useMemo(() => normalWeekAverages(entries, subjects, plan, today, 8), [entries, subjects, plan, today]);
  const [showWeeks, setShowWeeks] = useState(false);
  const goal = weeklyStudyOf(plan) * 60;

  return (
    <div data-testid="normal-week" style={{ padding: "20px 0 6px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={h2}>Your normal week</div>
        {avg.count > 0 && (
          <button style={linkBtn} onClick={() => setShowWeeks((v) => !v)}>
            {showWeeks ? "Hide weeks" : "Show weeks"}
          </button>
        )}
      </div>
      {!avg.count ? (
        <div style={note}>Averages appear after your first full week without a holiday.</div>
      ) : (
        <>
          <div className="stats">
            <Stat testId="avg-week" title="Average week" value={dur(avg.perWeek)} sub={avg.perWeek >= goal ? `goal is ${dur(goal)}` : `${dur(goal - avg.perWeek)} short of ${dur(goal)}`} />
            <Stat testId="avg-weekday" title="Weekdays" value={`${dur(avg.weekdayPerDay)} a day`} sub={`${dur(avg.weekdayPerWeek)} Monday to Friday`} />
            <Stat testId="avg-weekend" title="Weekends" value={`${dur(avg.weekendPerDay)} a day`} sub={`${dur(avg.weekendPerWeek)} Saturday and Sunday`} />
            <Stat testId="avg-hits" title="Weeks on goal" value={`${avg.hits} of ${avg.count}`} sub={avg.best ? `best: ${dur(avg.best.study)}` : ""} />
          </div>
          {showWeeks && (
            <div data-testid="pace-weeks" style={{ marginTop: 14, display: "grid", gap: 8 }}>
              {[...avg.weeks].reverse().map((wk) => (
                <div key={wk.ws} style={{ display: "grid", gridTemplateColumns: "110px 1fr 70px", gap: 10, alignItems: "center", fontSize: 13 }}>
                  <span style={{ color: C.inkSoft }}>from {shortDate(wk.ws)}</span>
                  <div style={{ height: 10, borderRadius: 5, overflow: "hidden", background: C.paperDeep }}>
                    <div style={{ height: "100%", width: `${Math.min(100, (wk.study / Math.max(wk.target, wk.study, 1)) * 100)}%`, background: C.forest }} />
                  </div>
                  <span style={{ textAlign: "right" }}>{dur(wk.study)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

import React, { useMemo, useState } from "react";
import { C, FONT, label, linkBtn, note } from "../theme";
import { periodRange } from "../lib/insights";
import { dur, fmtDay, parseKey } from "../lib/dates";
import { planFrom, withPlan } from "../lib/plan";
import { studyGoalFor, weekPace, yearStartKey } from "../lib/pace";
import { subjectTotals } from "../lib/subjects";
import GoalEditor from "./GoalEditor";

/*
  The top of Today: study this week against the goal, what today needs, and the
  month and year totals. Work that isn't study gets one quiet line and never
  counts toward the goal.
*/

const dow = (k) => parseKey(k).toLocaleDateString(undefined, { weekday: "short" });

const STATUS = {
  done: ["Goal reached", C.forest],
  ahead: ["Ahead of pace", C.forest],
  on: ["On pace", C.forest],
  behind: ["Behind pace", C.red],
  off: ["No goal this week", C.inkSoft],
};

export default function WeekGoal({ entries, subjects, settings, updateSettings, today, live = null, streak = 0, hidden = 0, tick, go }) {
  const plan = useMemo(() => planFrom(settings, subjects), [settings, subjects]);
  const [editing, setEditing] = useState(false);
  const change = (fn) => updateSettings((s) => withPlan(s, fn, subjects));

  const liveStudy = live && subjects.find((s) => s.id === live.subject)?.kind === "study" ? live.min : 0;
  const w = useMemo(() => weekPace(entries, subjects, plan, today, liveStudy), [entries, subjects, plan, today, liveStudy, tick]);
  const totals = useMemo(() => {
    const upTo = (from) => subjectTotals(entries, subjects, from, today);
    return { week: upTo(w.ws), month: upTo(today.slice(0, 8) + "01"), year: upTo(yearStartKey(today, plan)) };
  }, [entries, subjects, today, w.ws, plan]);

  // this week per subject, the running block included
  const rows = subjects
    .map((s) => ({ s, min: (totals.week.by[s.id]?.min || 0) + (live?.subject === s.id ? live.min : 0) }))
    .filter((r) => r.min > 0);
  const study = rows.filter((r) => r.s.kind === "study");
  const other = rows.filter((r) => r.s.kind !== "study");

  const [status, statusColor] = STATUS[w.status];
  const full = Math.max(w.target, w.done, 1);
  const todayLeft = Math.max(0, w.todayGoal - w.todayDone);
  const maxDay = Math.max(60, ...w.days.map((d) => d.done));
  const year = today.slice(0, 4);
  const month = parseKey(today).toLocaleDateString(undefined, { month: "long" });
  const monthGoal = studyGoalFor(periodRange("month", today, null, plan.startDate), plan)?.target;
  const midYearStart = plan.startDate && plan.startDate > `${year}-01-01`;

  return (
    <section data-testid="week-goal">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <h1 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>Study this week</h1>
        <button data-testid="pace-edit" style={linkBtn} onClick={() => setEditing((v) => !v)}>
          {editing ? "Done" : "Change goal"}
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginTop: 6 }}>
        <span data-testid="week-done" className="hero-num">
          {dur(w.done)}
        </span>
        {w.target > 0 && (
          <span data-testid="week-target" style={{ fontSize: 22, color: C.inkSoft }}>
            of {dur(w.target)}
          </span>
        )}
      </div>

      <div
        role="img"
        aria-label={`${dur(w.done)} of ${dur(w.target)} studied this week`}
        style={{ position: "relative", height: 16, borderRadius: 8, background: C.paperDeep, marginTop: 16 }}
      >
        <div style={{ display: "flex", height: "100%", borderRadius: 8, overflow: "hidden" }}>
          {study.map((r) => (
            <div key={r.s.id} className="bar" title={`${r.s.name}: ${dur(r.min)}`} style={{ width: `${(r.min / full) * 100}%`, background: r.s.color }} />
          ))}
        </div>
        {w.status !== "done" && w.status !== "off" && (
          <div title="Where an even pace puts you right now" style={{ position: "absolute", top: -4, bottom: -4, left: `${(w.expected / full) * 100}%`, width: 2, background: C.ink }} />
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 10, fontSize: 15 }}>
        <span data-testid="week-left">{w.status === "off" ? "Anything you do is a bonus." : w.left ? `${dur(w.left)} to go` : "Everything from here is extra."}</span>
        <span data-testid="week-status" style={{ color: statusColor, fontWeight: 600 }}>
          {status}
          {w.status === "behind" && ` by ${dur(-w.gap)}`}
        </span>
      </div>

      {study.length > 0 && (
        <div data-testid="week-subjects" style={{ display: "flex", flexWrap: "wrap", gap: "6px 20px", marginTop: 14 }}>
          {study.map((r) => (
            <button key={r.s.id} data-testid={`subject-total-${r.s.id}`} className="plain" title={`Open ${r.s.name}`} onClick={() => go(`/subject/${r.s.id}`)} style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 14 }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: r.s.color }} />
              {r.s.name} <span style={{ color: C.inkSoft }}>{dur(r.min)}</span>
            </button>
          ))}
        </div>
      )}
      {other.length > 0 && (
        <div data-testid="other-work" style={{ ...note, marginTop: 10 }}>
          Not counted as study: {other.map((r) => `${r.s.name} ${dur(r.min)}`).join(", ")}
        </div>
      )}

      {editing && <GoalEditor plan={plan} today={today} change={change} hidden={hidden} />}

      <div data-testid="week-days" style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 6, marginTop: 26 }}>
        {w.days.map((d) => (
          <button
            key={d.key}
            className="plain"
            disabled={!d.isPast && !d.isToday}
            title={`${fmtDay(d.key)}: ${d.done ? dur(d.done) : "nothing"}`}
            onClick={() => go(`/insights/day/${d.key}`)}
            style={{ textAlign: "center", opacity: 1, minWidth: 0 }}
          >
            <div style={{ height: 48, display: "flex", alignItems: "flex-end" }}>
              <div style={{ width: "100%", height: d.done ? `${Math.max(8, (d.done / maxDay) * 100)}%` : 3, borderRadius: d.done ? 5 : 2, background: d.done ? C.forest : C.paperDeep }} />
            </div>
            <div style={{ fontSize: 13, marginTop: 6, color: d.isToday ? C.ink : C.inkSoft, fontWeight: d.isToday ? 700 : 400 }}>{dow(d.key)}</div>
            <div className="day-min" style={{ fontSize: 12, color: C.inkSoft, minHeight: 17, whiteSpace: "nowrap" }}>
              {d.done ? dur(d.done) : ""}
            </div>
          </button>
        ))}
      </div>

      <div data-testid="frames" className="frames">
        <Total
          name="Today"
          value={dur(w.todayDone)}
          sub={w.todayGoal > 0 ? (todayLeft >= 0.5 ? `${dur(todayLeft)} left of ${dur(w.todayGoal)}` : `goal of ${dur(w.todayGoal)} reached`) : "no goal today"}
          onClick={() => go(`/insights/day/${today}`)}
        />
        <Total name={month} value={dur(totals.month.study + liveStudy)} sub={monthGoal ? `goal ${dur(monthGoal)}` : "this month"} onClick={() => go(`/insights/month/${today}`)} />
        <Total name={year} value={dur(totals.year.study + liveStudy)} sub={midYearStart ? `since ${parseKey(plan.startDate).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "this year"} onClick={() => go(`/insights/year/${today}`)} />
      </div>
      {streak > 1 && (
        <div data-testid="streak-chip" style={{ ...label, marginTop: 12 }}>
          You've studied {streak} days in a row.
        </div>
      )}
    </section>
  );
}

function Total({ name, value, sub, onClick }) {
  return (
    <button className="plain" onClick={onClick} style={{ textAlign: "left", fontFamily: FONT, minWidth: 0 }}>
      <div style={{ fontSize: 14, color: C.inkSoft }}>{name}</div>
      <div style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.3 }}>{value}</div>
      <div style={{ fontSize: 13, color: C.inkSoft }}>{sub}</div>
    </button>
  );
}

import React, { useMemo } from "react";
import { C, FONT, card, h2, label, linkBtn, note } from "../theme";
import { addDays, dayKey, fmtDay, dur, parseKey, shiftKey, todayKey, weekStartKey } from "../lib/dates";
import { subjectIndex, subjectOf } from "../lib/subjects";
import { countdownLabel, planFrom, upcoming } from "../lib/plan";
import { milestonesFor } from "../lib/milestones";
import { yearStartKey } from "../lib/pace";
import { subjectWeek } from "../lib/split";
import EntryList from "../components/EntryList";
import { MOODS } from "../components/DraftForm";

/* Everything about one subject: totals, the last 12 weeks, topics, deadlines, milestones. */
export default function SubjectPage({ entries, subjects, settings, route, go, onSave, onDelete }) {
  const idx = subjectIndex(subjects);
  const subj = idx[route.a] || null;
  const today = todayKey();
  const plan = useMemo(() => planFrom(settings, subjects), [settings, subjects]);
  const list = useMemo(() => entries.filter((e) => e.subject === route.a).sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt || 0) - (a.startedAt || 0)), [entries, route.a]);

  const stats = useMemo(() => {
    const ws = weekStartKey(today);
    const ms = today.slice(0, 8) + "01";
    const yearStart = yearStartKey(today);
    let year = 0,
      week = 0,
      month = 0,
      moodSum = 0,
      moodN = 0;
    const days = new Set();
    const topics = {};
    list.forEach((e) => {
      const m = Number(e.minutes) || 0;
      if (e.date >= yearStart) year += m;
      if (e.date >= ws) week += m;
      if (e.date >= ms) month += m;
      days.add(e.date);
      if (typeof e.mood === "number") {
        moodSum += e.mood;
        moodN++;
      }
      const t = e.project && e.project !== subj?.name ? e.project.trim() : "";
      if (t) topics[t] = (topics[t] || 0) + m;
    });
    const weeks = [];
    for (let w = 11; w >= 0; w--) {
      const s = shiftKey(ws, -7 * w);
      const e = shiftKey(s, 6);
      weeks.push({ s, min: list.filter((x) => x.date >= s && x.date <= e).reduce((a, x) => a + (Number(x.minutes) || 0), 0) });
    }
    return {
      year,
      week,
      month,
      days: days.size,
      blocks: list.length,
      avg: list.length ? list.reduce((a, e) => a + (Number(e.minutes) || 0), 0) / list.length : 0,
      first: list.length ? list[list.length - 1].date : null,
      mood: moodN ? moodSum / moodN : null,
      topics: Object.entries(topics)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8),
      weeks,
    };
  }, [list, today, subj?.name, plan]);

  if (!subj)
    return (
      <div style={{ padding: "22px 0" }}>
        That subject doesn't exist any more.{" "}
        <button style={linkBtn} onClick={() => go("/today")}>
          back to Today
        </button>
      </div>
    );

  const target = subjectWeek(entries, subjects, plan, today).find((t) => t.subject.id === subj.id && t.targetMin > 0);
  const deadlines = upcoming(plan, today, 60).filter((d) => d.subject === subj.id);
  const ms = milestonesFor(stats.year);
  const maxW = Math.max(60, ...stats.weeks.map((w) => w.min));
  const moodFace = stats.mood ? MOODS[Math.min(4, Math.max(0, Math.round(stats.mood) - 1))].face : null;

  return (
    <div data-testid="subject-page" className="page narrow">
      <div style={{ padding: "18px 0", borderBottom: `1px solid ${C.rule}` }}>
        <button style={linkBtn} onClick={() => window.history.back()}>
          Back
        </button>
        <div style={{ fontFamily: FONT, fontSize: 30, fontWeight: 600, color: subj.color, lineHeight: 1.1, marginTop: 6 }}>{subj.name}</div>
        <div style={label}>
          {subj.kind === "study" ? "study" : "other work, not study"}
          {!subj.active && " · archived"}
          {stats.first && ` · since ${fmtDay(stats.first)}`}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 12, marginTop: 14 }}>
          <Big title={today.slice(0, 4)} value={dur(stats.year)} color={subj.color} testId="subject-all" />
          <Big title="This week" value={dur(stats.week)} />
          <Big title="This month" value={dur(stats.month)} />
          <Big title="Blocks" value={stats.blocks} sub={stats.blocks ? `avg ${dur(stats.avg)} · ${stats.days} day${stats.days === 1 ? "" : "s"}` : ""} />
          {moodFace && <Big title="Usually feels" value={moodFace} sub={`${stats.mood.toFixed(1)}/5`} />}
        </div>
      </div>

      {(target || deadlines.length > 0) && (
        <div style={{ padding: "16px 0" }}>
          {target && (
            <div style={{ marginBottom: deadlines.length ? 14 : 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span style={label}>This week's share: {dur(target.targetMin)}</span>
                <span style={{ fontSize: 13, color: target.status === "behind" ? C.red : C.forest }}>
                  {dur(target.doneMin)} done{target.status === "done" ? "" : target.status === "on" ? ", on pace" : `, ${target.status}`}
                </span>
              </div>
              <div style={{ height: 10, background: C.paperDeep, marginTop: 6, position: "relative" }}>
                <div className="bar" style={{ width: `${Math.min(100, (target.doneMin / target.targetMin) * 100)}%`, height: "100%", background: subj.color }} />
              </div>
            </div>
          )}
          {deadlines.map((d) => (
            <div key={d.id} style={{ display: "flex", gap: 10, fontSize: 14, padding: "4px 0" }}>
              <span style={{ fontWeight: 600, flex: 1 }}>{d.title}</span>
              <span style={{ color: d.daysLeft <= 2 ? C.red : d.daysLeft <= 7 ? C.gold : C.inkSoft }}>
                {fmtDay(d.date)} · {countdownLabel(d.daysLeft)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div style={{ padding: "16px 0" }}>
        <div style={{ ...h2, marginBottom: 10 }}>Last 12 weeks</div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 110 }}>
          {stats.weeks.map((w) => (
            <button
              key={w.s}
              title={`Week of ${fmtDay(w.s)}: ${dur(w.min)}`}
              onClick={() => go(`/insights/week/${w.s}`)}
              style={{ flex: 1, height: `${(w.min / maxW) * 100}%`, minHeight: w.min ? 2 : 0, background: subj.color, border: "none", padding: 0, cursor: "pointer" }}
            />
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: C.inkSoft, marginTop: 3 }}>
          <span>{fmtDay(stats.weeks[0].s)}</span>
          <span>this week</span>
        </div>
      </div>

      <div style={{ padding: "16px 0", borderBottom: `1px solid ${C.rule}`, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 20 }}>
        <div>
          <div style={{ ...h2, marginBottom: 8 }}>Milestones</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {ms.all.map((m) => (
              <span
                key={m.min}
                title={m.done ? "reached" : `${dur(m.min - stats.year)} to go`}
                style={{
                  fontFamily: FONT,
                  fontSize: 13,
                  
                  padding: "4px 12px",
                  border: `1.5px ${m.done ? "solid" : "dashed"} ${m.done ? subj.color : C.rule}`,
                  color: m.done ? subj.color : C.inkSoft,
                  borderRadius: 20,
                }}
              >
                {m.done ? "★ " : ""}
                {m.label}
              </span>
            ))}
          </div>
          {ms.next && <div style={{ ...note, marginTop: 8 }}>{dur(ms.next.min - stats.year)} to {ms.next.label}.</div>}
        </div>
        {stats.topics.length > 0 && (
          <div>
            <div style={{ ...h2, marginBottom: 8 }}>Topics</div>
            {stats.topics.map(([t, m]) => (
              <div key={t} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, padding: "3px 0", borderTop: `1px dashed ${C.ruleFaint}` }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t}</span>
                <span style={{ color: C.inkSoft }}>{dur(m)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ padding: "16px 0 0" }}>
        <div style={{ ...h2, marginBottom: 10 }}>Recent blocks</div>
        <EntryList list={list.slice(0, 15)} showDate subjects={subjects} onSave={onSave} onDelete={onDelete} emptyText="Nothing logged for this subject yet." />
      </div>
    </div>
  );
}

function Big({ title, value, sub, color, testId }) {
  return (
    <div>
      <div style={label}>{title}</div>
      <div data-testid={testId} style={{ fontFamily: FONT, fontSize: 24, fontWeight: 600, color: color || C.ink, lineHeight: 1.15 }}>
        {value}
      </div>
      {sub && <div style={note}>{sub}</div>}
    </div>
  );
}

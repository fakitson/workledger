import React, { useMemo } from "react";
import Heatmap from "../components/Heatmap";
import { C, FONT, btn, card, ghostBtn, h2, label, note, toneColor } from "../theme";
import { fmtDay, dur, fmtMonth, hhmm, isValidKey, todayKey } from "../lib/dates";
import {
  PERIOD_KINDS,
  chartSeries,
  comparePrev,
  firstEntryKey,
  honestRead,
  periodRange,
  summarize,
  weekdayAverages,
} from "../lib/insights";
import { BarChart, GoalBar, HBars, Stat } from "../components/Charts";
import EntryList from "../components/EntryList";
import { SubjectBreakdown } from "../components/Subjects";
import NormalWeek from "../components/NormalWeek";
import { subjectTotals } from "../lib/subjects";
import { planFrom } from "../lib/plan";
import { studyEntries, studyGoalFor } from "../lib/pace";

const KIND_LABEL = { day: "Day", week: "Week", month: "Month", year: "Year" };
const NOW_LABEL = { day: "Today", week: "This week", month: "This month", year: "This year" };
const CHART_TITLE = { day: "Hour by hour", week: "Day by day", month: "Day by day", year: "Month by month" };
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/* Every number here is study time. Other work only shows in the subject list and a day's blocks. */
export default function InsightsPage({ entries, settings, subjects, route, go, recs, onSave, onDelete }) {
  const kind = PERIOD_KINDS.includes(route.a) ? route.a : route.a === "all" ? "year" : "week";
  const anchor = isValidKey(route.b) ? route.b : todayKey();
  const plan = useMemo(() => planFrom(settings, subjects), [settings, subjects]);
  const studied = useMemo(() => studyEntries(entries, subjects), [entries, subjects]);
  const firstKey = useMemo(() => firstEntryKey(entries), [entries]);
  const range = useMemo(() => periodRange(kind, anchor, firstKey, plan.startDate), [kind, anchor, firstKey, plan.startDate]);
  const sum = useMemo(() => summarize(studied, range.start, range.end), [studied, range]);
  const subj = useMemo(() => subjectTotals(entries, subjects, range.start, range.end), [entries, subjects, range]);
  const prev = useMemo(() => comparePrev(studied, range), [studied, range]);
  const goal = studyGoalFor(range, plan);
  const bars = useMemo(
    () => chartSeries(range, sum, (start, end) => studyGoalFor({ start, end }, plan)?.target || null),
    [range, sum, plan]
  );
  const dayList = kind === "day" ? entries.filter((e) => e.date === range.start) : [];
  const read = useMemo(() => honestRead(range, sum, prev, goal), [range, sum, prev, goal?.target, goal?.expected]);
  const weekdays = useMemo(() => weekdayAverages(range, sum), [range, sum]);

  const nav = (k, a) => go(`/insights/${k}/${a}`);
  const isNow = range.containsToday;
  const diff = prev ? sum.min - prev.min : 0;
  const hourMax = Math.max(1, ...sum.hours.map((h) => h.f + h.o));

  return (
    <div className="page narrow">
      {/* period picker */}
      <div style={{ padding: "0 0" }}>
        <div role="tablist" aria-label="Time frame" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {PERIOD_KINDS.map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={k === kind}
              onClick={() => nav(k, anchor)}
              style={{
                ...btn(k === kind ? C.ink : "transparent", k === kind ? C.paper : C.inkSoft),
                padding: "7px 14px",
              }}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
          {range.kind !== "all" && (
            <button aria-label="Previous period" disabled={!range.prevAnchor} style={{ ...ghostBtn(C.ink), padding: "6px 12px", flexShrink: 0 }} onClick={() => nav(kind, range.prevAnchor)}>
              ‹
            </button>
          )}
          <div style={{ flex: "1 1 auto", minWidth: 0 }}>
            <div data-testid="period-label" style={{ fontFamily: FONT, fontSize: 22, fontWeight: 600, lineHeight: 1.15 }}>
              {range.label}
            </div>
            {isNow && range.kind !== "all" && <div style={{ ...label, marginTop: 2 }}>in progress</div>}
          </div>
          {range.kind !== "all" && (
            <>
              {!isNow && (
                <button style={{ ...ghostBtn(), padding: "6px 12px", flexShrink: 0 }} onClick={() => nav(kind, todayKey())}>
                  {NOW_LABEL[kind]}
                </button>
              )}
              <button
                aria-label="Next period"
                disabled={!range.nextAnchor}
                style={{ ...ghostBtn(C.ink), padding: "6px 12px", flexShrink: 0 }}
                onClick={() => range.nextAnchor && nav(kind, range.nextAnchor)}
              >
                ›
              </button>
            </>
          )}
        </div>
      </div>

      {/* headline numbers */}
      <div style={{ padding: "18px 0 6px" }}>
        <div className="stats">
          <Stat
            testId="stat-worked"
            title="Study"
            value={dur(sum.min)}
            sub={
              prev
                ? `${diff >= 0 ? "▲ +" : "▼ −"}${dur(Math.abs(diff))} ${prev.text}`
                : `${sum.activeDays} active day${sum.activeDays === 1 ? "" : "s"}`
            }
          />
          <Stat
            testId="stat-focus"
            title="Sprints"
            value={dur(sum.focusMin)}
            color={sum.focusMin ? C.gold : undefined}
            sub={`${Math.round(sum.focusShare * 100)}% of your time · ${sum.focusSessions} session${sum.focusSessions === 1 ? "" : "s"}`}
          />
          {range.kind === "day" ? (
            <Stat
              title="Study window"
              value={sum.firstStart != null ? `${hhmm(sum.firstStart)}–${hhmm(sum.lastEnd)}` : "—"}
              sub={sum.firstStart != null ? `${dur(sum.lastEnd - sum.firstStart)} span, ${dur(sum.min)} studied` : "no start times"}
            />
          ) : (
            <Stat
              title="Active days"
              value={`${sum.activeDays}/${range.elapsedDays}`}
              sub={sum.activeDays ? `avg ${dur(sum.min / sum.activeDays)} per active day` : "no active days"}
            />
          )}
          <Stat
            title="Blocks"
            value={sum.sessions}
            sub={sum.sessions ? `avg ${dur(sum.avgSession)} · longest ${dur(sum.longest.minutes)}` : "none"}
          />
        </div>

        {goal && !range.isFuture && (
          <div style={{ marginTop: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
              <span style={label}>
                Goal · {dur(goal.target)} this {range.unit}
              </span>
              <span style={{ fontSize: 13, color: sum.min >= goal.target ? C.forest : sum.min >= goal.expected ? C.stamp : C.red }}>
                {sum.min >= goal.target
                  ? `✓ hit — ${Math.round((sum.min / goal.target) * 100)}%`
                  : isNow
                    ? `${Math.round((sum.min / goal.target) * 100)}% · ${sum.min >= goal.expected ? "on pace" : `${dur(goal.expected - sum.min)} behind pace`}`
                    : `missed — ${Math.round((sum.min / goal.target) * 100)}%`}
              </span>
            </div>
            <GoalBar value={sum.min} target={goal.target} expected={isNow ? goal.expected : null} />
            {isNow && <div style={{ ...note, marginTop: 5 }}>The dashed line is where an even pace puts you right now.</div>}
          </div>
        )}
      </div>

      {/* study by subject */}
      <div style={{ padding: "20px 0 6px" }}>
        <div style={{ ...h2, marginBottom: 12 }}>By subject</div>
        <SubjectBreakdown
          onPick={(id) => go(`/subject/${id}`)} testId="period-subjects" totals={subj} subjects={subjects} emptyText="No study logged in this period." />
      </div>

      {/* chart */}
      <div style={{ padding: "16px 0 6px" }}>
        <div style={{ ...h2, marginBottom: 10 }}>{CHART_TITLE[range.kind]}</div>
        <BarChart
          bars={bars}
          targetLabel={range.kind === "week" || range.kind === "month" ? "Daily goal" : "Monthly goal"}
          onBar={(b) => nav(b.drill.kind, b.drill.anchor)}
          subjects={subjects}
        />
        {range.kind !== "day" && <div style={{ ...note, marginTop: 6 }}>Tap a bar to open that {range.kind === "week" || range.kind === "month" ? "day" : "period"}.</div>}
        {range.kind === "day" && sum.min > 0 && sum.knownStartMin < sum.min && (
          <div style={{ ...note, marginTop: 6 }}>{dur(sum.min - sum.knownStartMin)} logged without a start time isn't placed on the hour chart.</div>
        )}
      </div>

      <NormalWeek entries={entries} subjects={subjects} settings={settings} />

      <Heatmap entries={entries} subjects={subjects} startDate={plan.startDate} go={go} />

      {/* honest read */}
      <div style={{ padding: "16px 0 6px" }}>
        <div style={{ ...card, background: C.paper }}>
          <div style={h2}>The honest read</div>
          <ul data-testid="honest-read" style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
            {read.map((r, i) => (
              <li key={i} style={{ display: "flex", gap: 10, fontSize: 14, lineHeight: 1.45, padding: "5px 0", borderTop: i ? `1px dashed ${C.ruleFaint}` : "none" }}>
                <span style={{ color: toneColor(r.tone), fontWeight: 600, width: 12, flexShrink: 0 }}>
                  {r.tone === "good" ? "+" : r.tone === "bad" ? "!" : "·"}
                </span>
                <span>{r.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* breakdowns */}
      {sum.min > 0 && (
        <div style={{ padding: "16px 0 6px", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 22 }}>
          <div>
            <div style={{ ...h2, marginBottom: 10 }}>Top topics</div>
            <HBars
              rows={sum.projectList.map((p) => ({
                key: p.name,
                name: p.name,
                value: p.min,
                focus: p.focusMin,
                right: `${dur(p.min)} · ${Math.round((p.min / sum.min) * 100)}%`,
                title: `${p.name}: ${dur(p.min)} over ${p.sessions} block${p.sessions === 1 ? "" : "s"}, ${dur(p.focusMin)} in sprints`,
              })).slice(0, 10)}
            />
          </div>
          {range.kind !== "day" && sum.knownStartMin > 0 && (
            <div>
              <div style={{ ...h2, marginBottom: 10 }}>When you study</div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 90, borderBottom: `1px solid ${C.rule}` }}>
                {sum.hours.map((h, i) => (
                  <div
                    key={i}
                    title={`${hhmm(i * 60)}–${hhmm((i + 1) * 60)}: ${dur(h.f + h.o)}`}
                    style={{ flex: 1, display: "flex", flexDirection: "column-reverse", height: "100%" }}
                  >
                    {Object.entries(h.by || {}).map(([id, v]) => (
                      <div key={id} style={{ height: `${(v / hourMax) * 100}%`, background: subjects.find((x) => x.id === id)?.color || C.shadow }} />
                    ))}
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: C.inkSoft, marginTop: 3 }}>
                {["00", "06", "12", "18", "24"].map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
              <div style={{ ...note, marginTop: 6 }}>Minutes by hour of day, from each block's start time.</div>
            </div>
          )}
          {(range.kind === "month" || range.kind === "year" || range.kind === "all") && (
            <div>
              <div style={{ ...h2, marginBottom: 10 }}>Average by weekday</div>
              <HBars
                rows={[1, 2, 3, 4, 5, 6, 0].map((d) => ({
                  key: String(d),
                  name: WEEKDAYS[d],
                  value: weekdays[d].avg,
                  right: dur(weekdays[d].avg),
                  title: `Average over ${weekdays[d].samples} ${WEEKDAYS[d]}s`,
                }))}
              />
            </div>
          )}
        </div>
      )}

      {range.kind === "day" && (
        <div style={{ padding: "16px 0 6px" }}>
          <div style={{ ...h2, marginBottom: 10 }}>Blocks</div>
          <EntryList list={dayList} subjects={subjects} onSave={onSave} onDelete={onDelete} emptyText="Nothing filed for this day." />
        </div>
      )}

      {/* all-time records */}
      <div style={{ padding: "22px 0 6px" }}>
        <div style={{ ...h2, marginBottom: 10 }}>Personal bests</div>
        <div className="stats">
          <Stat
            title="Best day"
            value={dur(recs.bestDay.min)}
            sub={recs.bestDay.key ? `${fmtDay(recs.bestDay.key)}` : "—"}
            onClick={recs.bestDay.key ? () => nav("day", recs.bestDay.key) : null}
          />
          <Stat
            title="Best week"
            value={dur(recs.bestWeek.min)}
            sub={recs.bestWeek.key ? `from ${fmtDay(recs.bestWeek.key)}` : "—"}
            onClick={recs.bestWeek.key ? () => nav("week", recs.bestWeek.key) : null}
          />
          <Stat
            title="Best month"
            value={dur(recs.bestMonth.min)}
            sub={recs.bestMonth.key ? `${fmtMonth(recs.bestMonth.key)}` : "—"}
            onClick={recs.bestMonth.key ? () => nav("month", recs.bestMonth.key) : null}
          />
          <Stat title="Streak" value={`${recs.streak} day${recs.streak === 1 ? "" : "s"}`} sub={`longest: ${recs.longestStreak}`} />
          <Stat
            title="Longest block"
            value={recs.longestSession ? dur(recs.longestSession.minutes) : "—"}
            sub={recs.longestSession ? `${recs.longestSession.project} · ${fmtDay(recs.longestSession.date)}` : ""}
          />
          <Stat
            title="Sprints in total"
            value={dur(recs.totalFocus)}
            color={C.gold}
            sub={recs.totalMin ? `${Math.round((recs.totalFocus / recs.totalMin) * 100)}% of ${dur(recs.totalMin)} total` : ""}
          />
        </div>
      </div>
    </div>
  );
}

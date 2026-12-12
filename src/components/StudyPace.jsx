import React, { useMemo, useState } from "react";
import { C, DISP, btn, ghostBtn, h2, input, label, linkBtn, note } from "../theme";
import { fmtDay, fmtMin, parseKey, shiftKey } from "../lib/dates";
import { planFrom, withPlan } from "../lib/plan";
import { breakDays, normalWeekAverages, upcomingBreaks, weekPace, weeklyStudyOf } from "../lib/pace";

/*
  STUDY PACE on Today: this week's study-only hours against the weekly target
  (default 20 h), what's left and what it takes per remaining day, plus the
  honest average of a normal week (weekdays vs weekends). Holidays/trips lower
  or remove the target for the days they cover.
*/

const hm = (m) => {
  const t = Math.round(m);
  if (t < 60) return `${t}m`;
  return `${Math.floor(t / 60)}h${t % 60 ? ` ${String(t % 60).padStart(2, "0")}m` : ""}`;
};
const dow = (k) => parseKey(k).toLocaleDateString(undefined, { weekday: "short" });
const shortDate = (k) => parseKey(k).toLocaleDateString(undefined, { day: "numeric", month: "short" });

const STATUS = {
  done: ["TARGET HIT", C.forest],
  ahead: ["AHEAD", C.forest],
  on: ["ON PACE", C.stamp],
  behind: ["BEHIND", C.red],
  off: ["BREAK WEEK", C.inkSoft],
};

function verdict(w, avg) {
  if (w.status === "off") return "No study target this week. Enjoy it — anything you do is a bonus.";
  if (w.status === "done") return `Week done: ${hm(w.done)} of ${hm(w.target)}. Everything from here is extra.`;
  const days = w.remainingDays;
  const per = hm(w.perDay);
  const need = days ? `${per} a day for the ${days} day${days === 1 ? "" : "s"} left (today included).` : "";
  if (w.status === "behind") {
    const usual = avg.count ? Math.max(avg.weekdayPerDay, avg.weekendPerDay) : 0;
    const stretch = usual && w.perDay > usual * 1.5 ? ` That's well above your normal ${hm(usual)} a day — start now, not later.` : "";
    return `${hm(-w.gap)} behind where you should be by now. To hit ${hm(w.target)} you need ${need}${stretch}`;
  }
  if (w.status === "ahead") return `${hm(w.gap)} ahead of pace. Keep it: ${need}`;
  return `On pace. Hold it: ${need}`;
}

export default function StudyPace({ entries, subjects, settings, updateSettings, today, liveStudyMin = 0, tick }) {
  const plan = useMemo(() => planFrom(settings, subjects), [settings, subjects]);
  const w = useMemo(() => weekPace(entries, subjects, plan, today, liveStudyMin), [entries, subjects, plan, today, liveStudyMin, tick]);
  const avg = useMemo(() => normalWeekAverages(entries, subjects, plan, today, 8), [entries, subjects, plan, today]);
  const weekly = weeklyStudyOf(plan);
  const [editing, setEditing] = useState(false);
  const [showWeeks, setShowWeeks] = useState(false);
  const change = (fn) => updateSettings((s) => withPlan(s, fn, subjects));
  const [st, color] = STATUS[w.status];
  const pct = w.target ? Math.min(100, (w.done / w.target) * 100) : 0;
  const expPct = w.target ? Math.min(100, (w.expected / w.target) * 100) : 0;
  const nextBreaks = upcomingBreaks(plan, today).slice(0, 3);
  const maxDay = Math.max(60, ...w.days.map((d) => Math.max(d.done, d.target))) * 1.15;
  const weeklyMin = weekly * 60;

  return (
    <div data-testid="study-pace" style={{ padding: "18px 20px", borderBottom: `2px solid ${C.ink}`, background: C.card }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <div style={h2}>STUDY PACE · {weekly}H WEEK</div>
        <button data-testid="pace-edit" style={linkBtn} onClick={() => setEditing((v) => !v)}>
          {editing ? "done" : "target & holidays"}
        </button>
      </div>

      {editing && <PaceEditor plan={plan} today={today} change={change} />}

      {/* ---------- this week ---------- */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10, marginTop: 12 }}>
        <Big title="Done this week" value={hm(w.done)} testId="pace-done" color={C.stamp} sub={liveStudyMin ? "incl. running block" : `of ${hm(w.target)} target`} />
        <Big title="Left" value={hm(w.left)} testId="pace-left" color={w.left ? C.ink : C.forest} sub={Math.abs(w.target - weeklyMin) > 1 ? `target cut to ${hm(w.target)} (holiday)` : "to hit target"} />
        <Big
          title="Needed per day"
          value={w.status === "done" || w.status === "off" ? "—" : hm(w.perDay)}
          testId="pace-perday"
          color={w.status === "behind" ? C.red : C.ink}
          sub={w.remainingDays ? `${w.remainingDays} day${w.remainingDays === 1 ? "" : "s"} left incl. today` : "week over"}
        />
        <Big title="Vs pace now" value={w.status === "off" ? "—" : `${w.gap >= 0 ? "+" : "−"}${hm(Math.abs(w.gap))}`} color={color} sub={<span style={{ color, fontWeight: 600 }}>{st}</span>} testId="pace-status" />
      </div>

      <div style={{ position: "relative", background: C.paperDeep, height: 16, border: `1px solid ${C.ruleFaint}`, marginTop: 14 }}>
        <div className="bar" style={{ width: `${pct}%`, height: "100%", background: w.status === "done" ? C.forest : w.status === "behind" ? C.red : C.stamp }} />
        {w.status !== "done" && w.status !== "off" && (
          <div title="Where you should be by now" style={{ position: "absolute", top: -4, bottom: -4, left: `${expPct}%`, borderLeft: `2px dashed ${C.ink}` }} />
        )}
      </div>
      <div style={{ ...note, marginTop: 4, display: "flex", justifyContent: "space-between" }}>
        <span>{Math.round(pct)}% of {hm(w.target)}</span>
        <span>dashed line = where you should be by now</span>
      </div>

      <div data-testid="pace-verdict" style={{ marginTop: 10, fontSize: 13, lineHeight: 1.5, borderLeft: `3px solid ${color}`, paddingLeft: 10 }}>
        {verdict(w, avg)}
      </div>

      {/* day strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 6, marginTop: 14 }} data-testid="pace-days">
        {w.days.map((d) => {
          const hitDay = d.target > 0 && d.done >= d.target;
          return (
            <div key={d.key} style={{ textAlign: "center" }} title={`${fmtDay(d.key)}: ${fmtMin(d.done)} of ${fmtMin(d.target)}`}>
              <div style={{ height: 54, display: "flex", alignItems: "flex-end", justifyContent: "center", position: "relative", background: d.isBreak ? `repeating-linear-gradient(45deg, transparent 0 4px, ${C.ruleFaint} 4px 5px)` : "transparent" }}>
                <div style={{ width: "70%", height: `${(d.done / maxDay) * 100}%`, background: hitDay ? C.forest : d.isPast && d.target > 0 ? C.red : C.stamp, opacity: d.isPast || d.isToday ? 1 : 0.4 }} />
                {d.target > 0 && <div style={{ position: "absolute", left: 0, right: 0, bottom: `${(d.target / maxDay) * 100}%`, borderTop: `1px dashed ${C.inkSoft}` }} />}
              </div>
              <div style={{ ...label, fontSize: 9, letterSpacing: "0.08em", color: d.isToday ? C.ink : C.inkSoft, fontWeight: d.isToday ? 700 : 400 }}>{dow(d.key)}</div>
              <div style={{ fontSize: 10, color: d.done ? C.ink : C.inkSoft }}>{d.done ? hm(d.done) : "·"}</div>
            </div>
          );
        })}
      </div>

      {/* ---------- normal week ---------- */}
      <div style={{ marginTop: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <div style={{ ...label, color: C.stamp }}>Your normal week {avg.count ? `· last ${avg.count} non-holiday week${avg.count === 1 ? "" : "s"}` : ""}</div>
          {avg.count > 0 && (
            <button style={linkBtn} onClick={() => setShowWeeks((v) => !v)}>
              {showWeeks ? "hide weeks" : "show weeks"}
            </button>
          )}
        </div>
        {!avg.count ? (
          <div style={{ ...note, marginTop: 6 }}>No finished normal week yet. Averages appear after your first full Monday–Sunday week.</div>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10, marginTop: 8 }}>
              <Big
                testId="avg-week"
                title="Average week"
                value={hm(avg.perWeek)}
                color={avg.perWeek >= weeklyMin ? C.forest : C.red}
                sub={avg.perWeek >= weeklyMin ? `≥ ${weekly}h target` : `${hm(weeklyMin - avg.perWeek)} short of ${weekly}h`}
              />
              <Big testId="avg-weekday" title="Weekday avg" value={`${hm(avg.weekdayPerDay)}/day`} sub={`${hm(avg.weekdayPerWeek)} Mon–Fri`} />
              <Big testId="avg-weekend" title="Weekend avg" value={`${hm(avg.weekendPerDay)}/day`} sub={`${hm(avg.weekendPerWeek)} Sat–Sun`} />
              <Big testId="avg-hits" title="Weeks on target" value={`${avg.hits}/${avg.count}`} color={avg.hits ? C.forest : C.red} sub={avg.best ? `best: ${hm(avg.best.study)}` : ""} />
            </div>
            <div style={{ ...note, marginTop: 8, lineHeight: 1.5 }}>
              {weekly}h a week is about {hm((weeklyMin * 0.8) / 5)} each weekday plus {hm((weeklyMin * 0.2) / 2)} each weekend day.{" "}
              {avg.perWeek < weeklyMin && `Right now you're at ${Math.round((avg.perWeek / weeklyMin) * 100)}% of that.`}
            </div>
            {showWeeks && (
              <div data-testid="pace-weeks" style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 5 }}>
                {[...avg.weeks].reverse().map((wk) => (
                  <div key={wk.ws} style={{ display: "grid", gridTemplateColumns: "92px 1fr 70px", gap: 8, alignItems: "center", fontSize: 11 }}>
                    <span style={{ color: C.inkSoft }}>wk of {shortDate(wk.ws)}</span>
                    <div style={{ position: "relative", height: 10, background: C.paperDeep }}>
                      <div style={{ display: "flex", height: "100%", width: `${Math.min(100, (wk.study / Math.max(wk.target, wk.study, 1)) * 100)}%` }}>
                        <div style={{ flex: wk.weekday || 0, background: wk.hit ? C.forest : C.stamp }} />
                        <div style={{ flex: wk.weekend || 0, background: C.gold }} />
                      </div>
                    </div>
                    <span style={{ textAlign: "right", color: wk.hit ? C.forest : C.ink }}>{hm(wk.study)}</span>
                  </div>
                ))}
                <div style={note}>
                  <span style={{ color: C.stamp }}>■</span> weekdays <span style={{ color: C.gold }}>■</span> weekend · bar full = target
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {nextBreaks.length > 0 && !editing && (
        <div style={{ ...note, marginTop: 12, lineHeight: 1.6 }} data-testid="pace-breaks">
          <span style={{ ...label, fontSize: 10 }}>Holidays · </span>
          {nextBreaks.map((b, i) => (
            <span key={b.id}>
              {i ? " · " : ""}
              {b.label} {shortDate(b.from)}–{shortDate(b.to)} ({b.hours ? `${b.hours}h/wk` : "off"})
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Big({ title, value, sub, color, testId }) {
  return (
    <div data-testid={testId} style={{ border: `1px solid ${C.rule}`, background: C.paper, padding: "10px 12px", minWidth: 0 }}>
      <div style={label}>{title}</div>
      <div style={{ fontFamily: DISP, fontSize: 24, fontWeight: 600, lineHeight: 1.15, color: color || C.ink }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: C.inkSoft, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

const smallBtn = { ...ghostBtn(), padding: "6px 12px", fontSize: 11 };

function PaceEditor({ plan, today, change }) {
  const weekly = weeklyStudyOf(plan);
  const breaks = plan.breaks || [];
  const [draft, setDraft] = useState(null);
  const setBreaks = (list) => change((p) => ({ ...p, breaks: list }));

  return (
    <div data-testid="pace-editor" style={{ marginTop: 12, border: `1.5px solid ${C.ink}`, background: C.paper, padding: "12px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={label}>Weekly study target · h</span>
        <input
          data-testid="pace-weekly"
          type="number"
          min="0"
          max="100"
          step="0.5"
          style={{ ...input, width: 80 }}
          value={weekly}
          onChange={(e) => {
            const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
            change((p) => ({ ...p, weeklyStudy: v }));
          }}
        />
        <span style={note}>study subjects only</span>
      </div>

      <div style={{ ...label, marginTop: 14 }}>Holidays &amp; trips</div>
      <div style={{ ...note, marginBottom: 6 }}>Days inside a holiday use its own weekly target instead (0 = no target, left out of averages either way).</div>
      {breaks.length === 0 && <div style={note}>None yet.</div>}
      {breaks.map((b) => (
        <div key={b.id} data-testid="pace-break-row" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "6px 0", borderBottom: `1px solid ${C.ruleFaint}`, opacity: b.to < today ? 0.55 : 1 }}>
          <span style={{ flex: "1 1 140px", fontSize: 13 }}>
            {b.label}
            {b.source === "calendar" && <span style={{ ...note, marginLeft: 6 }}>from calendar</span>}
          </span>
          <span style={{ fontSize: 12 }}>
            {fmtDay(b.from)} – {fmtDay(b.to)} · {breakDays(b)}d
          </span>
          <input
            aria-label={`${b.label} weekly hours`}
            type="number"
            min="0"
            step="0.5"
            style={{ ...input, width: 60 }}
            value={b.hours}
            onChange={(e) => setBreaks(breaks.map((x) => (x.id === b.id ? { ...x, hours: Math.max(0, Number(e.target.value) || 0) } : x)))}
          />
          <span style={note}>h/wk</span>
          <button style={{ ...linkBtn, color: C.red }} onClick={() => setBreaks(breaks.filter((x) => x.id !== b.id))}>
            remove
          </button>
        </div>
      ))}

      {draft ? (
        <div data-testid="pace-break-form" style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", marginTop: 10 }}>
          <label style={{ flex: "1 1 140px" }}>
            <div style={label}>Name</div>
            <input aria-label="Holiday name" style={input} value={draft.label} placeholder="e.g. Carnival" onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
          </label>
          <label>
            <div style={label}>From</div>
            <input aria-label="Holiday from" type="date" style={input} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          </label>
          <label>
            <div style={label}>To</div>
            <input aria-label="Holiday to" type="date" style={input} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          </label>
          <label>
            <div style={label}>h/wk</div>
            <input aria-label="Holiday hours" type="number" min="0" step="0.5" style={{ ...input, width: 60 }} value={draft.hours} onChange={(e) => setDraft({ ...draft, hours: e.target.value })} />
          </label>
          <button
            style={{ ...btn(C.ink, C.paper), padding: "7px 14px" }}
            onClick={() => {
              if (!draft.from || !draft.to) return;
              const [from, to] = draft.from <= draft.to ? [draft.from, draft.to] : [draft.to, draft.from];
              const id = `brk-${Date.now().toString(36)}`;
              setBreaks([...breaks, { id, label: draft.label.trim() || "Holiday", from, to, hours: Math.max(0, Number(draft.hours) || 0) }].sort((a, b) => a.from.localeCompare(b.from)));
              setDraft(null);
            }}
          >
            Add
          </button>
          <button style={smallBtn} onClick={() => setDraft(null)}>
            Cancel
          </button>
        </div>
      ) : (
        <button data-testid="pace-break-add" style={{ ...linkBtn, marginTop: 10 }} onClick={() => setDraft({ label: "", from: today, to: shiftKey(today, 6), hours: 0 })}>
          + add a holiday
        </button>
      )}
    </div>
  );
}

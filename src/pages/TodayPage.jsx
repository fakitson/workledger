import React, { useEffect, useMemo, useRef, useState } from "react";
import { C, DISP, big, btn, ghostBtn, h2, input, label, linkBtn, note } from "../theme";
import { addDays, clockFmt, dayKey, dowMon, mondayOf, fmtDay, fmtMin, hhmm, hrs, shiftKey, todayKey, weekStartKey } from "../lib/dates";
import { dayFraction, isVerified, summarize } from "../lib/insights";
import FocusView from "../components/FocusView";
import EntryList from "../components/EntryList";
import PlanPanel from "../components/PlanPanel";
import StudyPace from "../components/StudyPace";
import { planFrom, suggestNext } from "../lib/plan";
import Onboarding from "../components/Onboarding";
import ReviewPrompt from "../components/ReviewPrompt";
import { supabase } from "../supabaseClient";
import { GoalBar, Stat } from "../components/Charts";
import { SubjectBreakdown, SubjectPicker, SubjectTag, pickable } from "../components/Subjects";
import { subjectIndex, subjectOf, subjectTotals } from "../lib/subjects";

export default function TodayPage(p) {
  const { entries, settings, subjects, money, stats, recs, running, elapsedSec, focusDone, focusLeft, go, tick } = p;
  const [showPayslip, setShowPayslip] = useState(false);
  const [totalsFrame, setTotalsFrame] = useState("day");
  const [showRace, setShowRaceState] = useState(() => {
    try {
      return localStorage.getItem("wl:showRace") === "1";
    } catch {
      return false;
    }
  });
  const setShowRace = (v) => {
    setShowRaceState(v);
    try {
      localStorage.setItem("wl:showRace", v ? "1" : "0");
    } catch {
      /* ignore */
    }
  };
  const today = todayKey();

  /* ---------- study totals ---------- */
  const todayBy = useMemo(() => {
    const t = subjectTotals(entries, subjects, today, today);
    const m = {};
    Object.keys(t.by).forEach((k) => (m[k] = t.by[k].min));
    return m;
  }, [entries, subjects, today]);
  const totals = useMemo(() => {
    const ws = weekStartKey(today);
    if (totalsFrame === "day") return subjectTotals(entries, subjects, today, today);
    if (totalsFrame === "week") return subjectTotals(entries, subjects, ws, shiftKey(ws, 6));
    return subjectTotals(entries, subjects);
  }, [entries, subjects, today, totalsFrame]);
  const liveExtra = running ? { subject: running.subject, min: Math.floor(elapsedSec / 60) } : null;

  /* ---------- today readout ---------- */
  const day = useMemo(() => summarize(entries, today, today), [entries, today]);
  const typical = useMemo(() => {
    const s = summarize(entries, shiftKey(today, -28), shiftKey(today, -1));
    return s.activeDays ? s.min / s.activeDays : 0;
  }, [entries, today]);
  const liveMin = running ? elapsedSec / 60 : 0;
  const workedNow = day.min + liveMin;
  const dailyGoal = (Number(settings.dailyGoal) || 0) * 60;
  const expectedNow = dailyGoal * dayFraction();

  /* ---------- shadow race: this week vs trailing 4-week average, paced to now ---------- */
  const race = useMemo(() => {
    const verOn = {};
    entries.forEach((e) => {
      if (isVerified(e)) verOn[e.date] = (verOn[e.date] || 0) + e.minutes;
    });
    const now = new Date();
    const todayIdx = dowMon(now);
    const weekStart = mondayOf(now);
    let mine = 0;
    for (let d = 0; d <= todayIdx; d++) mine += verOn[dayKey(addDays(weekStart, d))] || 0;
    const frac = dayFraction(now);
    let weeksWithData = 0,
      total = 0,
      fullWeekTotal = 0;
    for (let w = 1; w <= 4; w++) {
      const ws = addDays(weekStart, -7 * w);
      let any = false,
        sum = 0,
        full = 0;
      for (let d = 0; d < 7; d++) {
        const m = verOn[dayKey(addDays(ws, d))] || 0;
        full += m;
        if (m > 0) any = true;
        if (d < todayIdx) sum += m;
        if (d === todayIdx) sum += frac * m;
      }
      if (!any) continue;
      weeksWithData++;
      total += sum;
      fullWeekTotal += full;
    }
    return {
      mine,
      shadowNow: weeksWithData ? total / weeksWithData : 0,
      shadowFullWeek: weeksWithData ? fullWeekTotal / weeksWithData : 0,
      weeksWithData,
    };
  }, [entries, tick]);

  /* ---------- payslip ---------- */
  const payslip = useMemo(() => {
    const now = new Date();
    const ws = dayKey(mondayOf(now));
    const we = dayKey(addDays(mondayOf(now), 6));
    let baseMin = 0,
      focusMin = 0,
      abortMin = 0;
    entries.forEach((e) => {
      if (!isVerified(e) || e.date < ws || e.date > we) return;
      const m = e.mult || 1;
      if (m === 1.5) focusMin += e.minutes;
      else if (m === 0.5) abortMin += e.minutes;
      else baseMin += e.minutes;
    });
    return {
      ws,
      baseMin,
      focusMin,
      abortMin,
      grossMin: baseMin + focusMin * 1.5 + abortMin * 0.5,
      premiumMin: focusMin * 0.5,
      penaltyMin: abortMin * 0.5,
      totalHrs: baseMin + focusMin + abortMin,
      isPayday: (now.getDay() === 5 && now.getHours() >= 18) || now.getDay() === 6 || now.getDay() === 0,
    };
  }, [entries, tick]);

  const delta = race.mine - race.shadowNow;
  const ahead = delta >= 0;
  const barMax = Math.max(race.mine, race.shadowNow, 60) * 1.15;

  const todays = entries.filter((e) => e.date === today);
  const recent = entries
    .filter((e) => e.date < today)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt || 0) - (a.startedAt || 0))
    .slice(0, 5);

  return (
    <div>
      {entries.length === 0 && !Array.isArray(settings.subjects) && <Onboarding onDone={p.onOnboarded} onRestore={p.openAccount} />}
      {entries.length === 0 && Array.isArray(settings.subjects) && (
        <div data-testid="empty-hint" style={{ margin: "16px 20px 0", border: `1.5px solid ${C.stamp}`, background: C.card, padding: "12px 14px" }}>
          <div style={{ ...label, color: C.stamp }}>Empty ledger</div>
          <div style={{ fontSize: 13, marginTop: 4, lineHeight: 1.5 }}>
            Logged work before at a different web address or on another device? Your history is still there — bring it over with Restore.
          </div>
          <button style={{ ...ghostBtn(), marginTop: 10, padding: "7px 14px" }} onClick={() => go("/ledger/backup")}>
            Restore my history →
          </button>
        </div>
      )}
      {!supabase && entries.length > 0 && (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > 7 * 86400000) && (
        <div
          data-testid="backup-reminder"
          style={{
            margin: "16px 20px 0",
            border: `1.5px solid ${C.gold}`,
            background: C.card,
            padding: "10px 14px",
            display: "flex",
            gap: 12,
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <div style={{ fontSize: 12, flex: "1 1 220px", lineHeight: 1.5 }}>
            <b>{settings.lastBackupAt ? `Last backup ${Math.floor((Date.now() - settings.lastBackupAt) / 86400000)} days ago.` : "No backup yet."}</b> Your
            ledger only lives in this browser — keep a copy in case it gets cleared.
          </div>
          <button style={{ ...btn(C.gold, C.paper), padding: "7px 14px" }} onClick={p.onBackup}>
            Download backup
          </button>
        </div>
      )}
      <ReviewPrompt entries={entries} subjects={subjects} settings={settings} go={go} />
      {!p.running && <BreakCard entries={entries} breakUntil={p.breakUntil} setBreakUntil={p.setBreakUntil} tick={p.tick} />}
      <Clock {...p} todayBy={todayBy} />

      <StudyPace
        entries={entries}
        subjects={subjects}
        settings={settings}
        updateSettings={p.updateSettings}
        today={today}
        tick={tick}
        liveStudyMin={running && subjectIndex(subjects)[running.subject]?.kind === "study" ? Math.floor(elapsedSec / 60) : 0}
      />

      <PlanPanel entries={entries} subjects={subjects} settings={settings} updateSettings={p.updateSettings} />

      {/* STUDY TOTALS */}
      <div style={{ padding: "18px 20px", borderBottom: `2px solid ${C.ink}`, background: C.card }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <div style={h2}>STUDY TOTALS</div>
          <div role="tablist" aria-label="Totals period" style={{ display: "flex", border: `1.5px solid ${C.ink}` }}>
            {[
              ["day", "Today"],
              ["week", "This week"],
              ["all", "All time"],
            ].map(([k, l], i) => (
              <button
                key={k}
                role="tab"
                aria-selected={totalsFrame === k}
                onClick={() => setTotalsFrame(k)}
                style={{
                  ...btn(totalsFrame === k ? C.ink : "transparent", totalsFrame === k ? C.paper : C.ink),
                  padding: "6px 12px",
                  borderLeft: i ? `1px solid ${C.rule}` : "none",
                }}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <SubjectBreakdown
          onPick={(id) => go(`/subject/${id}`)}
          testId="study-totals"
          totals={totals}
          subjects={subjects}
          extra={liveExtra}
          emptyText={totalsFrame === "day" ? "Nothing yet today. Pick a subject above and start the clock." : "Nothing logged in this period."}
        />
        <div style={{ ...note, marginTop: 10 }}>
          {running ? "Includes the block running now. " : ""}
          <button style={linkBtn} onClick={() => go(`/insights/${totalsFrame}/${today}`)}>
            more detail →
          </button>
        </div>
      </div>

      {/* TODAY SO FAR */}
      <div style={{ padding: "18px 20px", borderBottom: `2px solid ${C.ink}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
          <div style={h2}>TODAY SO FAR</div>
          <button style={linkBtn} onClick={() => go(`/insights/day/${today}`)}>
            full day breakdown →
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10, marginTop: 12 }}>
          <Stat
            testId="today-worked"
            title="Focused"
            value={fmtMin(workedNow)}
            sub={running ? `incl. ${fmtMin(liveMin)} running now` : `${fmtMin(day.vMin)} verified`}
          />
          <Stat
            title="Sprints"
            value={fmtMin(day.focusMin)}
            color={day.focusMin ? C.gold : undefined}
            sub={day.min ? `${Math.round(day.focusShare * 100)}% of today in finished sprints` : "no sprint yet"}
          />
          <Stat title="Blocks" value={day.sessions} sub={day.sessions ? `avg ${fmtMin(day.avgSession)}` : "none filed"} />
          <Stat
            title="Vs your usual"
            value={typical ? `${workedNow >= typical ? "+" : "−"}${fmtMin(Math.abs(workedNow - typical))}` : "—"}
            color={typical ? (workedNow >= typical ? C.forest : C.red) : undefined}
            sub={typical ? `typical day: ${fmtMin(typical)}` : "needs a few days of history"}
          />
        </div>
        {dailyGoal > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
              <span style={label}>Daily goal · {fmtMin(dailyGoal)}</span>
              <span style={{ fontSize: 12, color: workedNow >= dailyGoal ? C.forest : workedNow >= expectedNow ? C.stamp : C.red }}>
                {workedNow >= dailyGoal
                  ? `✓ goal hit — ${fmtMin(workedNow - dailyGoal)} over`
                  : `${fmtMin(dailyGoal - workedNow)} to go · ${workedNow >= expectedNow ? "on pace" : `${fmtMin(expectedNow - workedNow)} behind pace`}`}
              </span>
            </div>
            <GoalBar value={workedNow} target={dailyGoal} expected={expectedNow} />
          </div>
        )}
        {day.firstStart != null && (
          <div style={{ ...note, marginTop: 8 }}>
            First block started {hhmm(day.firstStart)} · last one ended {hhmm(day.lastEnd)}
          </div>
        )}
      </div>

      {/* TODAY'S BLOCKS */}
      <div style={{ padding: "18px 20px 18px", borderBottom: `2px solid ${C.ink}` }}>
        <div style={{ ...h2, fontSize: 16, marginBottom: 10 }}>TODAY'S BLOCKS</div>
        <EntryList
          list={todays}
          subjects={subjects}
          money={money}
          onSave={p.onSave}
          onDelete={p.onDelete}
          emptyText="No blocks yet today. Pick a subject, start the clock, and note what you got done when you stop."
        />
        {recent.length > 0 && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "22px 0 10px", gap: 8 }}>
              <div style={{ ...h2, fontSize: 16 }}>EARLIER</div>
              <button style={linkBtn} onClick={() => go("/ledger")}>
                full ledger →
              </button>
            </div>
            <EntryList list={recent} showDate subjects={subjects} money={money} onSave={p.onSave} onDelete={p.onDelete} />
          </>
        )}
      </div>
      {/* THE RACE */}
      <div style={{ padding: "18px 20px", borderBottom: `2px solid ${C.ink}`, background: C.card }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
          <button
            data-testid="race-toggle"
            aria-expanded={showRace}
            onClick={() => setShowRace(!showRace)}
            style={{ ...h2, background: "none", border: "none", padding: 0, cursor: "pointer", color: C.ink, textAlign: "left" }}
          >
            {showRace ? "▾" : "▸"} THIS WEEK vs THE SHADOW
          </button>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {race.weeksWithData > 0 && (
              <div
                style={{
                  fontFamily: DISP,
                  fontSize: 13,
                  letterSpacing: "0.14em",
                  color: ahead ? C.stamp : C.red,
                  border: `1.5px solid ${ahead ? C.stamp : C.red}`,
                  padding: "3px 10px",
                  transform: "rotate(-1.5deg)",
                }}
              >
                {ahead ? "AHEAD" : "BEHIND"} {ahead ? "+" : "−"}
                {money(Math.abs(delta))}
              </div>
            )}
            <button
              onClick={() => setShowPayslip((s) => !s)}
              style={{ ...ghostBtn(payslip.isPayday ? C.gold : C.stamp, payslip.isPayday ? C.gold : C.rule), padding: "5px 12px" }}
            >
              {payslip.isPayday ? "★ Payday" : "Payslip"}
            </button>
          </div>
        </div>

        {showRace && showPayslip && (
          <div style={{ marginTop: 14, border: `1.5px solid ${C.ink}`, background: C.paper, padding: "14px 16px" }}>
            <div style={{ ...label, color: C.ink }}>Payslip · week of {fmtDay(payslip.ws)}</div>
            <table style={{ width: "100%", fontSize: 13, marginTop: 10, borderCollapse: "collapse" }}>
              <tbody>
                <tr>
                  <td style={{ padding: "4px 0", color: C.inkSoft }}>Standard hours × 1.0</td>
                  <td style={{ textAlign: "right" }}>{fmtMin(payslip.baseMin)}</td>
                  <td style={{ textAlign: "right", width: 100 }}>{money(payslip.baseMin)}</td>
                </tr>
                <tr>
                  <td style={{ padding: "4px 0", color: C.inkSoft }}>Finished sprints × 1.5</td>
                  <td style={{ textAlign: "right" }}>{fmtMin(payslip.focusMin)}</td>
                  <td style={{ textAlign: "right", color: C.gold }}>{money(payslip.focusMin * 1.5)}</td>
                </tr>
                {payslip.abortMin > 0 && (
                  <tr>
                    <td style={{ padding: "4px 0", color: C.red }}>Abandoned sprints × 0.5</td>
                    <td style={{ textAlign: "right" }}>{fmtMin(payslip.abortMin)}</td>
                    <td style={{ textAlign: "right", color: C.red }}>{money(payslip.abortMin * 0.5)}</td>
                  </tr>
                )}
                <tr style={{ borderTop: `1.5px solid ${C.ink}` }}>
                  <td style={{ padding: "6px 0", fontWeight: 600 }}>Gross deposit</td>
                  <td style={{ textAlign: "right", fontWeight: 600 }}>{fmtMin(payslip.totalHrs)}</td>
                  <td style={{ textAlign: "right", fontFamily: DISP, fontSize: 17, fontWeight: 600, color: C.red }}>{money(payslip.grossMin)}</td>
                </tr>
              </tbody>
            </table>
            <div style={{ ...note, marginTop: 8 }}>
              {race.weeksWithData > 0 && `vs shadow: ${ahead ? "ahead by" : "behind by"} ${fmtMin(Math.abs(delta))}. `}
              {recs.weekRecordIsNow && "★ Week record in progress. "}
              {payslip.premiumMin > 0 && `Sprint bonus earned: ${money(payslip.premiumMin)}. `}
              {payslip.penaltyMin > 0 && `Lost to abandoned sprints: ${money(payslip.penaltyMin)}.`}
            </div>
          </div>
        )}

        {showRace && (
          <>
            {race.weeksWithData === 0 ? (
              <div style={{ fontSize: 13, color: C.inkSoft, marginTop: 10 }}>
                No shadow yet. This week becomes the baseline — everything you log now is the ghost you'll race next week.
              </div>
            ) : (
              <div style={{ marginTop: 14 }}>
                <RaceBar name="You" value={race.mine} max={barMax} fill={C.fill[3]} color={C.ink} />
                <RaceBar
                  name="Shadow"
                  value={race.shadowNow}
                  max={barMax}
                  fill={`repeating-linear-gradient(45deg, ${C.shadow}, ${C.shadow} 5px, transparent 5px, transparent 9px)`}
                  color={C.shadow}
                />
                <div style={{ ...note, marginTop: 8 }}>
                  Shadow = trailing {race.weeksWithData}-week average of verified time, paced to this moment. Full-week target: {hrs(race.shadowFullWeek)} h.
                </div>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10, marginTop: 14 }}>
              <RecordTile
                title="Day record"
                value={`${hrs(recs.bestDay.min)} h`}
                flag={recs.dayRecordIsToday && "★ NEW — SET TODAY"}
                sub={recs.bestDay.key ? fmtDay(recs.bestDay.key) : "—"}
                onClick={recs.bestDay.key ? () => go(`/insights/day/${recs.bestDay.key}`) : null}
              />
              <RecordTile
                title="Week record"
                value={`${hrs(recs.bestWeek.min)} h`}
                flag={recs.weekRecordIsNow && "★ LIVE — THIS WEEK"}
                sub={recs.bestWeek.key ? `week of ${fmtDay(recs.bestWeek.key)}` : "—"}
                onClick={recs.bestWeek.key ? () => go(`/insights/week/${recs.bestWeek.key}`) : null}
              />
              <RecordTile
                title="Today · verified"
                value={fmtMin(recs.today)}
                sub={recs.bestDay.min > recs.today ? `${fmtMin(recs.bestDay.min - recs.today)} to the record` : "record pace"}
              />
              <RecordTile title="Streak" value={`${stats.streak} d`} sub={`days in a row · best ${recs.longestStreak} d`} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function RaceBar({ name, value, max, fill, color }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
      <div style={{ ...label, width: 62, color }}>{name}</div>
      <div style={{ flex: 1, background: C.paperDeep, height: 22 }}>
        <div className="bar" style={{ width: `${Math.min(100, (value / max) * 100)}%`, height: "100%", background: fill }} />
      </div>
      <div style={{ fontFamily: DISP, fontSize: 18, fontWeight: 600, width: 70, textAlign: "right", color }}>{hrs(value)} h</div>
    </div>
  );
}

function RecordTile({ title, value, flag, sub, onClick }) {
  const inner = (
    <>
      <div style={label}>{title}</div>
      <div style={big}>
        {value} {flag && <span style={{ fontSize: 11, color: C.red, letterSpacing: "0.14em" }}>{flag}</span>}
      </div>
      <div style={note}>
        {sub}
        {onClick && <span style={{ color: C.stamp }}> · view →</span>}
      </div>
    </>
  );
  const base = { textAlign: "left", padding: "6px 0", minWidth: 0 };
  return onClick ? (
    <button onClick={onClick} style={{ ...base, background: "none", border: "none", cursor: "pointer", fontFamily: "inherit", color: "inherit" }}>
      {inner}
    </button>
  ) : (
    <div style={base}>{inner}</div>
  );
}

function Clock({
  entries,
  settings,
  running,
  elapsedSec,
  focusDone,
  focusLeft,
  money,
  subjects,
  projectField,
  setProjectField,
  subjectField,
  setSubjectField,
  start,
  pause,
  resume,
  stop,
  manual,
  inCooldown,
  topics,
  todayBy,
  onSubjectsChange,
  backdate,
  retag,
}) {
  const idx = useMemo(() => subjectIndex(subjects), [subjects]);
  const picked = idx[subjectField];

  /*
    Keyboard: idle → 1–9 pick a subject, S start, F 50′ sprint.
    Running → Space pause/resume, E end. Ignored while typing or while a block is being filed.
  */
  const [bigClock, setBig] = useState(false);
  const [retagging, setRetagging] = useState(false);
  useEffect(() => {
    if (!running) {
      setBig(false);
      setRetagging(false);
    }
  }, [!!running]);
  const keys = useRef({});
  keys.current = { setBig, running, subjects, subjectField, setSubjectField, start, stop, pause, resume, inCooldown };
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      if (document.getElementById("draft")) return;
      const k = keys.current;
      const key = e.key.toLowerCase();
      if (k.running) {
        if (key === " " && k.running.mode === "normal") {
          e.preventDefault();
          k.running.pausedAt ? k.resume() : k.pause();
        } else if (key === "e") k.stop();
        else if (key === "z") k.setBig((b) => !b);
        return;
      }
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= 9) {
        const s = pickable(k.subjects, k.subjectField)[n - 1];
        if (s) k.setSubjectField(s.id);
        return;
      }
      const ok = k.subjects.some((s) => s.id === k.subjectField) && !k.inCooldown;
      if (key === "s" && ok) k.start("normal");
      if (key === "f" && ok) k.start("focus", 50);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const hasKeyboard = typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

  if (running) {
    const subj = subjectOf(idx, running);
    const topic = running.project && running.project !== subj.name ? running.project : "";
    return (
      <div style={{ padding: "18px 20px", borderBottom: `1px solid ${C.rule}`, borderLeft: `8px solid ${subj.color}` }}>
        {bigClock && <FocusView running={running} subject={subj} elapsedSec={elapsedSec} focusDone={focusDone} focusLeft={focusLeft} pause={pause} resume={resume} stop={stop} onClose={() => setBig(false)} />}
        <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
          {!running.pausedAt && <div className="pulse" style={{ width: 9, height: 9, background: subj.color, borderRadius: 9 }} />}
          {running.pausedAt && (
            <div style={{ fontFamily: DISP, fontSize: 12, letterSpacing: "0.14em", color: C.inkSoft, border: `1px solid ${C.rule}`, padding: "2px 8px" }}>
              PAUSED
            </div>
          )}
          <div style={{ fontFamily: DISP, fontSize: 38, fontWeight: 600, letterSpacing: "0.04em", lineHeight: 1, color: running.pausedAt ? C.inkSoft : C.ink }}>
            {clockFmt(elapsedSec)}
          </div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div data-testid="running-subject">
              <SubjectTag subject={subj} />
              <span style={{ ...label, marginLeft: 8 }}>{subj.kind === "study" ? "study" : "other focus"}</span>
              {retag && (
                <button data-testid="retag" style={{ ...linkBtn, marginLeft: 8, fontSize: 11 }} onClick={() => setRetagging((x) => !x)}>
                  {retagging ? "done" : "change"}
                </button>
              )}
            </div>
            {topic && !retagging && <div style={{ fontSize: 14, marginTop: 2 }}>{topic}</div>}
            {running.mode === "focus" ? (
              <div style={{ fontSize: 12, marginTop: 2 }}>
                <span style={{ color: C.gold }}>Sprint · {running.targetMin} min</span> ·{" "}
                {focusDone ? (
                  <span style={{ color: C.gold, fontWeight: 600 }}>target hit, stop whenever you like</span>
                ) : (
                  <span style={{ color: C.inkSoft }}>{clockFmt(focusLeft)} to go</span>
                )}
              </div>
            ) : (
              running.pauseCount > 0 && <div style={{ fontSize: 12, color: C.inkSoft, marginTop: 2 }}>paused ×{running.pauseCount}</div>
            )}
          </div>
          {running.mode === "normal" && backdate && (
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }} title="Forgot to start the clock? Add the minutes you already did.">
              <span style={{ fontSize: 10, color: C.inkSoft }}>forgot?</span>
              {[5, 15].map((m) => (
                <button key={m} data-testid={`backdate-${m}`} style={{ ...ghostBtn(C.inkSoft), padding: "4px 8px" }} onClick={() => backdate(m)}>
                  +{m}′
                </button>
              ))}
            </span>
          )}
          {running.mode === "normal" &&
            (running.pausedAt ? (
              <button style={btn(C.stamp, C.paper)} onClick={resume}>
                Resume
              </button>
            ) : (
              <button style={ghostBtn(C.ink)} onClick={pause}>
                Pause
              </button>
            ))}
          <button style={btn(focusDone ? C.gold : C.ink, C.paper)} onClick={stop}>
            {running.mode === "focus" ? (focusDone ? "Finish sprint" : "Give up sprint") : "Stop"}
          </button>
          <button data-testid="open-focus-view" title="Big clock, screen stays on" style={{ ...ghostBtn(C.inkSoft), padding: "8px 10px" }} onClick={() => setBig(true)}>
            ⛶ big clock
          </button>
        </div>
        {retagging && (
          <div data-testid="retag-panel" style={{ marginTop: 14, borderTop: `1px dashed ${C.rule}`, paddingTop: 12 }}>
            <div style={{ ...label, marginBottom: 6 }}>Started on the wrong thing? Switch it, the time stays.</div>
            <SubjectPicker subjects={subjects} value={running.subject} onChange={(id) => id && retag({ subject: id })} compact />
            <div style={{ ...label, marginTop: 10 }}>Topic · optional</div>
            <input
              aria-label="Running topic"
              style={{ ...input, maxWidth: 360 }}
              value={topic}
              placeholder="e.g. Week 4 lecture"
              onChange={(e) => retag({ project: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && setRetagging(false)}
            />
          </div>
        )}
        {running.mode === "focus" && !focusDone && (
          <div style={{ fontSize: 11, color: C.red, marginTop: 8 }}>
            Sprints can't be paused. Stopping before {running.targetMin} min still logs the time, but the wallet pays half for it.
          </div>
        )}
        {hasKeyboard && (
          <div data-testid="key-hint" style={{ fontSize: 10, color: C.inkSoft, marginTop: 8, letterSpacing: "0.05em" }}>
            keys: {running.mode === "normal" ? "space pause · " : ""}E end · Z big clock
          </div>
        )}
      </div>
    );
  }

  const suggestions = (picked && topics[picked.id]) || [];
  const next = suggestNext(entries, subjects, planFrom(settings, subjects), todayKey());
  const can = !!picked && !inCooldown;
  return (
    <div style={{ padding: "18px 20px", borderBottom: `1px solid ${C.rule}` }}>
      <div style={{ ...h2, marginBottom: 10 }}>WHAT ARE YOU FOCUSING ON?</div>
      {next && next.subject.id !== subjectField && (
        <button
          data-testid="suggest-next"
          onClick={() => setSubjectField(next.subject.id)}
          style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap", width: "100%", textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: C.ink, background: C.card, border: `1.5px dashed ${next.subject.color}`, padding: "8px 12px", marginBottom: 12 }}
        >
          <span style={{ ...label, color: next.subject.color }}>Study next →</span>
          <span style={{ fontWeight: 600 }}>{next.subject.name}</span>
          <span style={{ fontSize: 12, color: C.inkSoft }}>{next.reason}</span>
        </button>
      )}
      <SubjectPicker subjects={subjects} value={subjectField} onChange={setSubjectField} minutesBy={todayBy} hotkeys onSubjectsChange={onSubjectsChange} />
      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginTop: 16 }}>
        <div style={{ flex: "1 1 220px" }}>
          <div style={label}>Topic · optional</div>
          <input
            aria-label="Topic"
            style={input}
            value={projectField}
            list="topic-names"
            placeholder={picked ? `e.g. ${suggestions[0] || "Week 4 lecture"}` : "e.g. Week 4 lecture"}
            onChange={(e) => setProjectField(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && can && start("normal")}
          />
          <datalist id="topic-names">
            {suggestions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>
        <button style={btn(picked ? picked.color : C.ink, C.paper)} disabled={!can} onClick={() => start("normal")}>
          {inCooldown ? "…" : "Start"}
        </button>
        <button style={ghostBtn(C.gold, C.gold)} disabled={!can} onClick={() => start("focus", 50)}>
          Sprint 50′
        </button>
        <button style={ghostBtn(C.gold, C.gold)} disabled={!can} onClick={() => start("focus", 90)}>
          Sprint 90′
        </button>
        <button style={ghostBtn()} onClick={() => manual()}>
          Log past block
        </button>
      </div>
      <div style={{ ...note, marginTop: 8 }}>
        {picked
          ? `Start = open clock you can pause. Sprint = fixed length, no pausing, 1.5× wallet bonus if you finish.`
          : "Pick what you're focusing on (or press 1–9), then Start."}
        {hasKeyboard && <span data-testid="key-hint"> Keys: 1–9 pick · S start · F 50′ sprint.</span>}
      </div>
    </div>
  );
}

/* After a solid block: offer a short break, then count it down. Ending it is a chime + notification (see App). */
function BreakCard({ entries, breakUntil, setBreakUntil }) {
  const [skipped, setSkipped] = useState(() => {
    try {
      return localStorage.getItem("wl:breakFor");
    } catch {
      return null;
    }
  });
  const skip = (id) => {
    setSkipped(id);
    try {
      localStorage.setItem("wl:breakFor", id);
    } catch {}
  };
  const now = Date.now();
  const last = entries.reduce((a, e) => (e.endedAt && (!a || e.endedAt > a.endedAt) ? e : a), null);
  if (breakUntil && breakUntil > now) {
    const left = Math.ceil((breakUntil - now) / 1000);
    return (
      <div data-testid="break-card" style={{ padding: "14px 20px", borderBottom: `1px solid ${C.rule}`, background: C.card, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 22 }}>☕</span>
        <div style={{ flex: "1 1 160px" }}>
          <div style={label}>On a break</div>
          <div style={{ fontFamily: DISP, fontSize: 26, fontWeight: 600, lineHeight: 1.1 }}>{clockFmt(left).replace(/^00:/, "")}</div>
        </div>
        <button style={{ ...ghostBtn(C.inkSoft), padding: "6px 12px" }} onClick={() => setBreakUntil(breakUntil + 5 * 60000)}>
          +5′
        </button>
        <button style={{ ...btn(C.ink, C.paper), padding: "6px 12px" }} onClick={() => setBreakUntil(null)}>
          Back to it
        </button>
      </div>
    );
  }
  if (!last || Number(last.minutes) < 25 || now - last.endedAt > 15 * 60000 || skipped === last.id) return null;
  const suggest = Number(last.minutes) >= 80 ? 15 : Number(last.minutes) >= 45 ? 10 : 5;
  return (
    <div data-testid="break-offer" style={{ padding: "12px 20px", borderBottom: `1px solid ${C.rule}`, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ fontSize: 13, flex: "1 1 200px" }}>
        <b>{fmtMin(Number(last.minutes))} done.</b> Take a proper break, the timer will call you back.
      </span>
      {[5, 10, 15].map((m) => (
        <button
          key={m}
          data-testid={`break-${m}`}
          style={{ ...(m === suggest ? btn(C.stamp, C.paper) : ghostBtn(C.stamp, C.stamp)), padding: "6px 12px" }}
          onClick={() => {
            skip(last.id);
            setBreakUntil(Date.now() + m * 60000);
          }}
        >
          ☕ {m}′
        </button>
      ))}
      <button style={{ ...linkBtn, color: C.inkSoft }} onClick={() => skip(last.id)}>
        skip
      </button>
    </div>
  );
}

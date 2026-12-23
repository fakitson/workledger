import React, { useEffect, useMemo, useRef, useState } from "react";
import { C, FONT, btn, ghostBtn, h2, input, label, linkBtn, note } from "../theme";
import { clockFmt, dur, todayKey } from "../lib/dates";
import FocusView from "../components/FocusView";
import EntryList from "../components/EntryList";
import PlanPanel from "../components/PlanPanel";
import WeekGoal from "../components/WeekGoal";
import { planFrom, suggestNext } from "../lib/plan";
import Onboarding from "../components/Onboarding";
import ReviewPrompt from "../components/ReviewPrompt";
import { supabase } from "../supabaseClient";
import { SubjectPicker, SubjectTag, pickable } from "../components/Subjects";
import { subjectIndex, subjectOf, subjectTotals } from "../lib/subjects";

/* Today: the week's study goal, the clock, today's blocks, and the goals beside them. */
export default function TodayPage(p) {
  const { entries, hiddenCount, settings, subjects, recs, running, elapsedSec, go, tick } = p;
  const today = todayKey();
  const empty = entries.length === 0 && !hiddenCount;

  const todayBy = useMemo(() => {
    const t = subjectTotals(entries, subjects, today, today);
    return Object.fromEntries(Object.entries(t.by).map(([k, r]) => [k, r.min]));
  }, [entries, subjects, today]);
  const live = running ? { subject: running.subject, min: Math.floor(elapsedSec / 60) } : null;
  const todays = entries.filter((e) => e.date === today);

  return (
    <div className="page">
      {empty && !Array.isArray(settings.subjects) && <Onboarding onDone={p.onOnboarded} onRestore={p.openAccount} />}
      {empty && Array.isArray(settings.subjects) && (
        <div data-testid="empty-hint" className="notice">
          <span style={{ flex: "1 1 260px" }}>Logged work on another device or web address? You can bring that history over.</span>
          <button style={{ ...ghostBtn(), padding: "7px 14px" }} onClick={() => go("/ledger/backup")}>
            Restore my history
          </button>
        </div>
      )}
      {!supabase && entries.length > 0 && (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > 7 * 86400000) && (
        <div data-testid="backup-reminder" className="notice">
          <span style={{ flex: "1 1 260px" }}>
            <b>{settings.lastBackupAt ? `Last backup ${Math.floor((Date.now() - settings.lastBackupAt) / 86400000)} days ago.` : "No backup yet."}</b> Your ledger only lives in this browser, so keep a
            copy.
          </span>
          <button style={{ ...ghostBtn(), padding: "7px 14px" }} onClick={p.onBackup}>
            Download backup
          </button>
        </div>
      )}
      <ReviewPrompt entries={entries} subjects={subjects} settings={settings} go={go} />

      <div className={running ? "today is-running" : "today"}>
        <div className="today-week">
          <WeekGoal
            entries={entries}
            subjects={subjects}
            settings={settings}
            updateSettings={p.updateSettings}
            today={today}
            live={live}
            streak={recs.streak}
            hidden={hiddenCount}
            tick={tick}
            go={go}
          />
        </div>
        <div className="today-clock">
          {!running && <BreakCard entries={entries} breakUntil={p.breakUntil} setBreakUntil={p.setBreakUntil} tick={tick} />}
          <Clock {...p} todayBy={todayBy} />
        </div>
        <div className="today-goals">
          <PlanPanel entries={entries} subjects={subjects} settings={settings} updateSettings={p.updateSettings} />
        </div>
        <section className="today-blocks">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
            <h2 style={{ ...h2, margin: 0 }}>Today's blocks</h2>
            <button style={linkBtn} onClick={() => go("/ledger")}>
              All blocks
            </button>
          </div>
          <EntryList list={todays} subjects={subjects} onSave={p.onSave} onDelete={p.onDelete} emptyText="Nothing yet today." />
        </section>
      </div>
    </div>
  );
}

function Clock({
  entries,
  settings,
  running,
  elapsedSec,
  focusDone,
  focusLeft,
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
    Keyboard: idle → 1–9 pick a subject, S start, F 50 min sprint.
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
      <div className="panel">
        {bigClock && <FocusView running={running} subject={subj} elapsedSec={elapsedSec} focusDone={focusDone} focusLeft={focusLeft} pause={pause} resume={resume} stop={stop} onClose={() => setBig(false)} />}
        <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
          {!running.pausedAt && <div className="pulse" style={{ width: 9, height: 9, background: subj.color, borderRadius: 9 }} />}
          {running.pausedAt && (
            <div style={{ ...label, fontWeight: 600 }}>Paused</div>
          )}
          <div style={{ fontFamily: FONT, fontSize: 46, fontWeight: 600, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: running.pausedAt ? C.inkSoft : C.ink }}>
            {clockFmt(elapsedSec)}
          </div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div data-testid="running-subject">
              <SubjectTag subject={subj} />
              <span style={{ ...label, marginLeft: 8 }}>{subj.kind === "study" ? "" : "not study"}</span>
              {retag && (
                <button data-testid="retag" style={{ ...linkBtn, marginLeft: 8, fontSize: 13 }} onClick={() => setRetagging((x) => !x)}>
                  {retagging ? "done" : "change"}
                </button>
              )}
            </div>
            {topic && !retagging && <div style={{ fontSize: 15, marginTop: 2 }}>{topic}</div>}
            {running.mode === "focus" ? (
              <div style={{ fontSize: 13, marginTop: 2 }}>
                <span style={{ color: C.gold }}>Sprint · {running.targetMin} min</span> ·{" "}
                {focusDone ? (
                  <span style={{ color: C.gold, fontWeight: 600 }}>target hit, stop whenever you like</span>
                ) : (
                  <span style={{ color: C.inkSoft }}>{clockFmt(focusLeft)} to go</span>
                )}
              </div>
            ) : (
              running.pauseCount > 0 && <div style={{ fontSize: 13, color: C.inkSoft, marginTop: 2 }}>paused ×{running.pauseCount}</div>
            )}
          </div>
          {running.mode === "normal" && backdate && (
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }} title="Forgot to start the clock? Add the minutes you already did.">
              <span style={{ fontSize: 12, color: C.inkSoft }}>forgot?</span>
              {[5, 15].map((m) => (
                <button key={m} data-testid={`backdate-${m}`} style={{ ...ghostBtn(C.inkSoft), padding: "4px 8px" }} onClick={() => backdate(m)}>
                  +{m} min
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
            Big clock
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
          <div style={{ fontSize: 13, color: C.red, marginTop: 8 }}>
            Sprints can't be paused. Stopping before {running.targetMin} min still logs the time as a sprint you gave up.
          </div>
        )}
        {hasKeyboard && (
          <div data-testid="key-hint" style={{ fontSize: 12, color: C.inkSoft, marginTop: 8 }}>
            Keys: {running.mode === "normal" ? "space pauses, " : ""}E ends, Z opens the big clock
          </div>
        )}
      </div>
    );
  }

  const suggestions = (picked && topics[picked.id]) || [];
  const next = suggestNext(entries, subjects, planFrom(settings, subjects), todayKey());
  const can = !!picked && !inCooldown;
  return (
    <section className="panel">
      <h2 style={{ ...h2, margin: "0 0 14px" }}>What are you studying?</h2>
      <SubjectPicker subjects={subjects} value={subjectField} onChange={setSubjectField} minutesBy={todayBy} hotkeys onSubjectsChange={onSubjectsChange} />
      {next && next.subject.id !== subjectField && (
        <button data-testid="suggest-next" className="plain" onClick={() => setSubjectField(next.subject.id)} style={{ textAlign: "left", fontSize: 14, marginTop: 14, color: C.inkSoft }}>
          Maybe <span style={{ color: next.subject.color, fontWeight: 600 }}>{next.subject.name}</span> next: {next.reason}
        </button>
      )}
      <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap", marginTop: 20 }}>
        <div style={{ flex: "1 1 200px" }}>
          <div style={label}>Topic, if you like</div>
          <input
            aria-label="Topic"
            style={input}
            value={projectField}
            list="topic-names"
            placeholder={suggestions[0] || "Week 4 lecture"}
            onChange={(e) => setProjectField(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && can && start("normal")}
          />
          <datalist id="topic-names">
            {suggestions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>
        <button className="start" style={{ ...btn(picked ? picked.color : C.ink, C.card), fontSize: 16, padding: "13px 34px" }} disabled={!can} onClick={() => start("normal")}>
          {inCooldown ? "…" : "Start"}
        </button>
      </div>
      <div style={{ display: "flex", gap: "10px 20px", flexWrap: "wrap", marginTop: 18 }}>
        {[50, 90].map((m) => (
          <button key={m} style={linkBtn} title="Fixed length, no pausing" disabled={!can} onClick={() => start("focus", m)}>
            Sprint {m} min
          </button>
        ))}
        <button style={linkBtn} onClick={() => manual()}>
          Log past block
        </button>
      </div>
      {hasKeyboard && (
        <div data-testid="key-hint" style={{ ...note, marginTop: 14 }}>
          Keys: 1 to 9 pick, S starts, F sprints
        </div>
      )}
    </section>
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
      <div data-testid="break-card" className="notice">
        <span style={{ fontSize: 22 }}>☕</span>
        <div style={{ flex: "1 1 160px" }}>
          <div style={label}>On a break</div>
          <div style={{ fontFamily: FONT, fontSize: 26, fontWeight: 600, lineHeight: 1.1 }}>{clockFmt(left).replace(/^00:/, "")}</div>
        </div>
        <button style={{ ...ghostBtn(C.inkSoft), padding: "6px 12px" }} onClick={() => setBreakUntil(breakUntil + 5 * 60000)}>
          +5 min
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
    <div data-testid="break-offer" className="notice">
      <span style={{ fontSize: 14, flex: "1 1 200px" }}>
        <b>{dur(Number(last.minutes))} done.</b> Take a proper break, the timer will call you back.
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
          {m} min
        </button>
      ))}
      <button style={{ ...linkBtn, color: C.inkSoft }} onClick={() => skip(last.id)}>
        skip
      </button>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from "react";
import { C, DISP, MONO, btn, card, ghostBtn, h2, input, label, linkBtn, note } from "../theme";
import { fmtDay, fmtDayLong, fmtMin, isValidKey, parseKey, shiftKey, todayKey, weekStartKey } from "../lib/dates";
import { subjectIndex, subjectOf } from "../lib/subjects";
import { ENERGY, MOODS, dayFacts, getDaily, getWeekly, reviewStreak, weekFacts, weekReviewMood, withDaily, withWeekly } from "../lib/reviews";

/* ---------- small shared bits ---------- */

const CSS = `
@media (prefers-reduced-motion: no-preference) {
  .rv-flip { animation: rvFlip .38s cubic-bezier(.2,.8,.2,1) both; transform-origin: 50% 0; }
  .rv-rise { animation: rvRise .45s cubic-bezier(.2,.8,.2,1) both; }
  .rv-thump { animation: rvThump .5s cubic-bezier(.3,1.6,.5,1) both; }
  .rv-tap { transition: transform .12s ease, background .15s ease, color .15s ease; }
  .rv-tap:active { transform: scale(.95); }
}
@keyframes rvFlip { from { opacity: 0; transform: perspective(700px) rotateX(-14deg) translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes rvRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes rvThump { 0% { opacity: 0; transform: scale(1.9) rotate(-9deg); } 100% { opacity: 1; transform: scale(1) rotate(var(--rot, -2deg)); } }
.rv-tap:hover { outline: 2px solid ${C.stamp}; outline-offset: -2px; }
`;

const fmtShort = (m) => fmtMin(m).replace(/^0h /, "");

function Stamp({ text, color = C.stamp, rot = -2, size = 26, testId = "review-stamp" }) {
  return (
    <div
      data-testid={testId}
      className="rv-thump"
      style={{
        "--rot": `${rot}deg`,
        display: "inline-block",
        fontFamily: DISP,
        fontSize: size,
        fontWeight: 600,
        letterSpacing: "0.16em",
        color,
        border: `2.5px solid ${color}`,
        outline: `1.5px solid ${color}`,
        outlineOffset: 3,
        padding: "6px 14px 4px",
        transform: `rotate(${rot}deg)`,
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        opacity: 0.92,
      }}
    >
      {text}
    </div>
  );
}

function Dots({ n, at }) {
  return (
    <div aria-hidden style={{ display: "flex", gap: 6 }}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} style={{ width: i === at ? 22 : 8, height: 8, background: i <= at ? C.stamp : C.ruleFaint, transition: "width .25s" }} />
      ))}
    </div>
  );
}

function SubjectChip({ s, on, onClick, testId, sub }) {
  return (
    <button
      type="button"
      className="rv-tap"
      data-testid={testId}
      aria-pressed={on}
      onClick={onClick}
      style={{
        textAlign: "left",
        cursor: "pointer",
        fontFamily: "inherit",
        borderStyle: "solid",
        borderWidth: "1.5px 1.5px 1.5px 8px",
        borderColor: `${on ? s.color : C.rule} ${on ? s.color : C.rule} ${on ? s.color : C.rule} ${s.color}`,
        background: on ? s.color : C.card,
        color: on ? C.paper : C.ink,
        padding: "11px 12px 9px",
        minWidth: 0,
      }}
    >
      <div style={{ fontFamily: DISP, fontSize: 15, fontWeight: 600, letterSpacing: "0.04em", lineHeight: 1.15 }}>{s.name}</div>
      {sub && <div style={{ fontSize: 11, marginTop: 3, color: on ? C.paper : C.inkSoft }}>{sub}</div>}
    </button>
  );
}

const chipGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 8 };

function MiniBars({ rows, max }) {
  const m = Math.max(1, max ?? Math.max(0, ...rows.map((r) => r.min)));
  return (
    <div>
      {rows.map((r) => (
        <div key={r.subject.id} style={{ padding: "4px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
              <span style={{ width: 9, height: 9, background: r.subject.color, flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.subject.name}</span>
            </span>
            <b style={{ whiteSpace: "nowrap" }}>{fmtMin(r.min)}</b>
          </div>
          <div style={{ height: 6, background: C.paperDeep, marginTop: 3 }}>
            <div className="bar" style={{ width: `${(r.min / m) * 100}%`, height: "100%", background: r.subject.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Facts({ list }) {
  if (!list.length) return null;
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 0" }}>
      {list.map((f, i) => (
        <li key={i} className="rv-rise" style={{ animationDelay: `${0.15 + i * 0.08}s`, fontSize: 13, lineHeight: 1.45, padding: "6px 0", borderTop: `1px dashed ${C.ruleFaint}`, display: "flex", gap: 8 }}>
          <span style={{ color: C.gold, fontFamily: DISP }}>✦</span>
          <span>{f}</span>
        </li>
      ))}
    </ul>
  );
}

const Empty = ({ children }) => (
  <div style={{ ...note, fontSize: 13, color: C.ink, padding: "10px 12px", border: `1px dashed ${C.rule}`, background: C.paperDeep, lineHeight: 1.5 }}>{children}</div>
);

/* ---------- page ---------- */

export default function ReviewPage({ entries = [], subjects = [], settings = {}, updateSettings, route = {}, go }) {
  const today = todayKey();
  const mode = route.a === "week" ? "week" : "day";
  const raw = isValidKey(route.b) ? route.b : today;
  const key = raw > today ? today : raw;
  const ws = weekStartKey(key);
  const streak = reviewStreak(settings, today);

  const nav = (m, k) => go(`/review/${m}/${k}`);
  const prevKey = mode === "day" ? shiftKey(key, -1) : shiftKey(ws, -7);
  const nextKey = mode === "day" ? shiftKey(key, 1) : shiftKey(ws, 7);
  const canNext = mode === "day" ? nextKey <= today : nextKey <= today;
  const title = mode === "day" ? (key === today ? "Today" : key === shiftKey(today, -1) ? "Yesterday" : fmtDay(key)) : ws === weekStartKey(today) ? "This week" : `Week of ${fmtDay(ws)}`;

  const tab = (m, text) => {
    const on = mode === m;
    return (
      <button
        type="button"
        data-testid={`review-tab-${m}`}
        onClick={() => nav(m, m === "week" ? (mode === "week" ? ws : weekStartKey(key)) : mode === "week" ? (shiftKey(ws, 6) > today ? today : shiftKey(ws, 6)) : key)}
        style={{ ...btn(on ? C.ink : "transparent", on ? C.paper : C.ink), border: `1.5px solid ${C.ink}`, padding: "8px 16px", flex: "0 0 auto" }}
      >
        {text}
      </button>
    );
  };
  const arrow = (dir, k, enabled) => (
    <button
      type="button"
      aria-label={dir < 0 ? "Previous" : "Next"}
      data-testid={dir < 0 ? "review-prev" : "review-next-period"}
      disabled={!enabled}
      onClick={() => nav(mode, k)}
      style={{ ...ghostBtn(C.ink), padding: "6px 12px", fontSize: 16, lineHeight: 1 }}
    >
      {dir < 0 ? "‹" : "›"}
    </button>
  );

  return (
    <div style={{ padding: "18px 16px 40px", maxWidth: 760, margin: "0 auto" }}>
      <style>{CSS}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ display: "flex" }}>
          {tab("day", "Day")}
          {tab("week", "Week")}
        </div>
        <div style={{ flex: 1 }} />
        {streak > 0 && (
          <span data-testid="review-streak" style={{ ...label, color: C.red, letterSpacing: "0.1em" }}>
            🔥 {streak}-day streak
          </span>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        {arrow(-1, prevKey, true)}
        <div style={{ flex: 1, textAlign: "center", minWidth: 0 }}>
          <div style={{ ...h2, fontSize: 20 }}>{title}</div>
          <div style={{ ...note }}>{mode === "day" ? fmtDayLong(key) : `${fmtDay(ws)} – ${fmtDay(shiftKey(ws, 6))}`}</div>
        </div>
        {arrow(1, nextKey, canNext)}
      </div>
      {mode === "day" ? (
        <DailyReview key={key} dateKey={key} entries={entries} subjects={subjects} settings={settings} updateSettings={updateSettings} today={today} go={go} />
      ) : (
        <WeeklyReview key={ws} ws={ws} entries={entries} subjects={subjects} settings={settings} updateSettings={updateSettings} today={today} />
      )}
    </div>
  );
}

/* ---------- daily ---------- */

function DailyReview({ dateKey, entries, subjects, settings, updateSettings, today, go }) {
  const saved = getDaily(settings, dateKey);
  const facts = useMemo(() => dayFacts(entries, subjects, dateKey), [entries, subjects, dateKey]);
  const [editing, setEditing] = useState(!saved);
  const [step, setStep] = useState(0);
  const [d, setD] = useState(() => ({ mood: null, energy: null, mvp: facts.rows[0]?.subject.id || null, tomorrow: null, word: "", ...(saved || {}) }));

  const studied = facts.rows; // subjects with time on this day
  const active = subjects.filter((s) => s.active);
  const steps = ["mood", "energy", ...(studied.length ? ["mvp"] : []), "tomorrow", "word"];
  const cur = steps[Math.min(step, steps.length - 1)];

  const save = (patch = {}) => {
    const data = { mood: d.mood, energy: d.energy, mvp: studied.length ? d.mvp : null, tomorrow: d.tomorrow, word: (d.word || "").trim().slice(0, 40), ...patch, doneAt: Date.now() };
    updateSettings((s) => withDaily(s, dateKey, data));
    setD(data);
    setEditing(false);
  };
  const advance = (patch) => {
    const nd = { ...d, ...patch };
    setD(nd);
    if (step < steps.length - 1) setTimeout(() => setStep((x) => Math.min(x + 1, steps.length - 1)), 160);
  };

  if (!editing && saved) return <DayStamp dateKey={dateKey} data={saved} facts={facts} subjects={subjects} settings={settings} today={today} onEdit={() => { setStep(0); setEditing(true); }} />;

  const q = (kicker, text, sub) => (
    <div style={{ marginBottom: 16 }}>
      <div style={{ ...label, color: C.stamp }}>{kicker}</div>
      <div style={{ fontFamily: DISP, fontSize: 26, fontWeight: 600, lineHeight: 1.15, marginTop: 4 }}>{text}</div>
      {sub && <div style={{ ...note, marginTop: 4, fontSize: 12 }}>{sub}</div>}
    </div>
  );

  let body = null;
  if (cur === "mood")
    body = (
      <>
        {q("1 · Vibe check", dateKey === today ? "How did today feel?" : "How did that day feel?", facts.focus ? `${fmtMin(facts.focus)} logged · ${facts.blocks} block${facts.blocks === 1 ? "" : "s"}` : "Nothing logged — even 25 minutes counts. Still worth a check-in.")}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 6 }}>
          {MOODS.map((m) => {
            const on = d.mood === m.v;
            return (
              <button
                key={m.v}
                type="button"
                className="rv-tap"
                data-testid={`mood-${m.v}`}
                aria-pressed={on}
                onClick={() => advance({ mood: m.v })}
                style={{ cursor: "pointer", border: `1.5px solid ${on ? C.ink : C.rule}`, background: on ? C.ink : C.card, color: on ? C.paper : C.ink, padding: "12px 0 8px", fontFamily: "inherit", minWidth: 0 }}
              >
                <div style={{ fontSize: 30, lineHeight: 1 }}>{m.emoji}</div>
                <div style={{ ...label, fontSize: 10, letterSpacing: "0.1em", color: "inherit", marginTop: 6 }}>{m.word}</div>
              </button>
            );
          })}
        </div>
      </>
    );
  else if (cur === "energy")
    body = (
      <>
        {q("2 · Battery", "Energy level?")}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
          {ENERGY.map((e) => {
            const on = d.energy === e.v;
            return (
              <button
                key={e.v}
                type="button"
                className="rv-tap"
                data-testid={`energy-${e.v}`}
                aria-pressed={on}
                onClick={() => advance({ energy: e.v })}
                style={{ cursor: "pointer", border: `1.5px solid ${on ? C.ink : C.rule}`, background: on ? C.ink : C.card, color: on ? C.paper : C.ink, padding: "16px 0 10px", fontFamily: "inherit" }}
              >
                <div style={{ fontSize: 30, lineHeight: 1 }}>{e.emoji}</div>
                <div style={{ fontFamily: DISP, fontSize: 14, letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 6 }}>{e.word}</div>
              </button>
            );
          })}
        </div>
      </>
    );
  else if (cur === "mvp")
    body = (
      <>
        {q("3 · Award ceremony", "Today's MVP subject 🏆", "The one that deserves the trophy. Most time is pre-picked.")}
        <div style={chipGrid}>
          {studied.map((r) => (
            <SubjectChip key={r.subject.id} s={r.subject} on={d.mvp === r.subject.id} testId={`mvp-${r.subject.id}`} sub={fmtMin(r.min)} onClick={() => advance({ mvp: r.subject.id })} />
          ))}
        </div>
      </>
    );
  else if (cur === "tomorrow")
    body = (
      <>
        {q(`${steps.indexOf("tomorrow") + 1} · Next up`, dateKey === today ? "Tomorrow's #1?" : "Next day's #1?", "Tap the subject that gets first dibs.")}
        <div style={chipGrid}>
          {active.map((s) => (
            <SubjectChip key={s.id} s={s} on={d.tomorrow === s.id} testId={`tomorrow-${s.id}`} onClick={() => advance({ tomorrow: s.id })} />
          ))}
        </div>
      </>
    );
  else
    body = (
      <>
        {q(`${steps.length} · Optional`, "One word for today?", "Totally skippable.")}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            data-testid="review-word"
            autoFocus
            maxLength={40}
            value={d.word || ""}
            onChange={(e) => setD({ ...d, word: e.target.value })}
            placeholder="productive · chaotic · cosy · …"
            style={{ ...input, fontSize: 20, fontFamily: DISP, letterSpacing: "0.04em", padding: "8px 2px" }}
          />
        </form>
      </>
    );

  const last = step >= steps.length - 1;
  return (
    <div data-testid="review-daily">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <Dots n={steps.length} at={Math.min(step, steps.length - 1)} />
        <span style={note}>~30 seconds · all taps</span>
      </div>
      <div key={cur} className="rv-flip" style={{ ...card, padding: "18px 16px 18px", boxShadow: `4px 4px 0 ${C.ruleFaint}` }}>
        {body}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
        <button type="button" style={linkBtn} disabled={step === 0} onClick={() => setStep((x) => Math.max(0, x - 1))}>
          ← back
        </button>
        <div style={{ flex: 1 }} />
        {saved && (
          <button type="button" style={{ ...linkBtn, color: C.inkSoft }} onClick={() => setEditing(false)}>
            cancel
          </button>
        )}
        {last ? (
          <>
            {!d.word && (
              <button type="button" style={{ ...linkBtn, color: C.inkSoft }} onClick={() => save({ word: "" })}>
                skip
              </button>
            )}
            <button type="button" data-testid="review-next" style={btn(C.stamp, C.paper)} onClick={() => save()}>
              File the day ✓
            </button>
          </>
        ) : (
          <button type="button" data-testid="review-next" style={ghostBtn()} onClick={() => setStep((x) => x + 1)}>
            {d[cur] ? "next →" : "skip →"}
          </button>
        )}
      </div>
    </div>
  );
}

function DayStamp({ dateKey, data, facts, subjects, settings, today, onEdit }) {
  const idx = subjectIndex(subjects);
  const mood = MOODS.find((m) => m.v === data.mood);
  const energy = ENERGY.find((e) => e.v === data.energy);
  const mvp = data.mvp ? subjectOf(idx, { subject: data.mvp }) : null;
  const tomorrow = data.tomorrow ? subjectOf(idx, { subject: data.tomorrow }) : null;
  const streak = reviewStreak(settings, today);
  return (
    <div data-testid="review-daily" style={{ ...card, padding: "20px 16px", position: "relative", boxShadow: `4px 4px 0 ${C.ruleFaint}`, overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...label }}>Daily review · {fmtDay(dateKey)}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
            {mood && <span style={{ fontSize: 34, lineHeight: 1 }} title={mood.word}>{mood.emoji}</span>}
            {energy && <span style={{ fontSize: 22, lineHeight: 1 }} title={energy.word}>{energy.emoji}</span>}
            {data.word && <span style={{ fontFamily: DISP, fontSize: 22, fontWeight: 600 }}>“{data.word}”</span>}
          </div>
        </div>
        <div style={{ padding: "6px 4px 0 0" }}>
          <Stamp text="Day filed ✓" color={C.forest} rot={-3} />
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 18 }}>
        <div>
          <div style={label}>Study</div>
          <div style={{ fontFamily: DISP, fontSize: 28, fontWeight: 600, color: C.stamp, lineHeight: 1.1 }}>{fmtMin(facts.study)}</div>
        </div>
        <div>
          <div style={label}>Total focus</div>
          <div style={{ fontFamily: DISP, fontSize: 28, fontWeight: 600, lineHeight: 1.1 }}>{fmtMin(facts.focus)}</div>
        </div>
      </div>
      <div style={{ marginTop: 10 }}>{facts.rows.length ? <MiniBars rows={facts.rows} /> : <Empty>Nothing logged — even 25 minutes counts.</Empty>}</div>

      {(mvp || tomorrow) && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 14 }}>
          {mvp && (
            <div style={{ borderLeft: `5px solid ${mvp.color}`, padding: "4px 10px" }}>
              <div style={label}>🏆 MVP</div>
              <div style={{ fontFamily: DISP, fontSize: 15, fontWeight: 600, color: mvp.color }}>{mvp.name}</div>
            </div>
          )}
          {tomorrow && (
            <div style={{ borderLeft: `5px solid ${tomorrow.color}`, padding: "4px 10px" }}>
              <div style={label}>→ Next #1</div>
              <div style={{ fontFamily: DISP, fontSize: 15, fontWeight: 600, color: tomorrow.color }}>{tomorrow.name}</div>
            </div>
          )}
        </div>
      )}

      <Facts list={facts.funFacts} />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: DISP, fontSize: 14, letterSpacing: "0.08em", color: streak > 1 ? C.red : C.inkSoft }}>
          {streak > 1 ? `🔥 ${streak}-day review streak` : streak === 1 ? "🔥 Streak started — come back tomorrow" : ""}
        </span>
        <button type="button" data-testid="review-edit" style={linkBtn} onClick={onEdit}>
          edit
        </button>
      </div>
    </div>
  );
}

/* ---------- weekly ---------- */

function WeeklyReview({ ws, entries, subjects, settings, updateSettings, today }) {
  const saved = getWeekly(settings, ws);
  const facts = useMemo(() => weekFacts(entries, subjects, ws), [entries, subjects, ws]);
  const idx = subjectIndex(subjects);
  const moodW = weekReviewMood(settings, ws);
  const streak = reviewStreak(settings, today);
  const [editing, setEditing] = useState(!saved);
  const [shown, setShown] = useState(saved ? 5 : 1);
  const [d, setD] = useState(() => ({ rating: 0, win: "", winEntryId: null, priorities: [], ...(saved || {}) }));
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    if (shown > 1 && editing) {
      const el = document.querySelector(`[data-rv-sec="${shown - 1}"]`);
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [shown, editing]);

  const save = () => {
    const data = { rating: d.rating || null, win: (d.win || "").trim().slice(0, 140), winEntryId: d.winEntryId || null, priorities: d.priorities || [], doneAt: Date.now() };
    updateSettings((s) => withWeekly(s, ws, data));
    setD(data);
    setEditing(false);
    setShown(5);
  };

  const blockLabel = (e) => {
    const s = subjectOf(idx, e);
    return `${s.name} · ${fmtShort(e.minutes)} · ${parseKey(e.date).toLocaleDateString(undefined, { weekday: "short" })}${e.project ? ` — ${e.project}` : ""}`;
  };

  const sec = (i, kicker, children) =>
    shown > i ? (
      <section data-rv-sec={i} className="rv-flip" style={{ ...card, padding: "18px 16px", marginBottom: 12, boxShadow: `4px 4px 0 ${C.ruleFaint}`, scrollMarginTop: 12 }}>
        <div style={{ ...label, color: C.stamp, marginBottom: 8 }}>{kicker}</div>
        {children}
      </section>
    ) : null;

  const pct = facts.vsPrevPct;
  const empty = facts.blocks === 0;
  const leader = facts.rows;
  const maxRow = Math.max(1, ...leader.map((r) => r.min));
  const readonly = !editing;

  const togglePri = (id) => {
    const p = d.priorities || [];
    setD({ ...d, priorities: p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? [...p.slice(1), id] : [...p, id] });
  };

  return (
    <div data-testid="review-weekly">
      <div style={{ textAlign: "center", margin: "0 0 14px" }}>
        <div style={{ fontFamily: DISP, fontSize: 30, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", lineHeight: 1 }}>Week wrapped</div>
        <div style={{ ...note, marginTop: 4 }}>{readonly ? "Filed. Here's how it went." : "Five quick cards. Tap through."}</div>
      </div>

      {sec(0, "01 · The big number",
        empty ? (
          <Empty>Nothing logged this week yet — even 25 minutes counts.</Empty>
        ) : (
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontFamily: DISP, fontSize: 56, fontWeight: 600, color: C.stamp, lineHeight: 1 }}>{fmtMin(facts.study)}</span>
              <span style={{ ...label }}>studied</span>
            </div>
            <div style={{ marginTop: 6, fontSize: 14 }}>
              <b>{fmtMin(facts.focus)}</b> total focus · {facts.blocks} block{facts.blocks === 1 ? "" : "s"} · {facts.activeDays}/7 days
            </div>
            <div style={{ marginTop: 10, fontFamily: DISP, fontSize: 16, letterSpacing: "0.06em", color: pct == null ? C.inkSoft : pct >= 0 ? C.forest : C.red }}>
              {pct == null ? "First week on the books — no comparison yet." : `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% study vs last week (${fmtMin(facts.prevStudy)})`}
            </div>
            <div style={{ display: "flex", gap: 4, alignItems: "flex-end", height: 56, marginTop: 14 }}>
              {facts.days.map((day) => {
                const m = Math.max(1, ...facts.days.map((x) => x.focus));
                return (
                  <div key={day.key} style={{ flex: 1, textAlign: "center" }} title={`${day.dow}: ${fmtMin(day.focus)}`}>
                    <div style={{ height: 40, display: "flex", alignItems: "flex-end" }}>
                      <div style={{ width: "100%", height: `${Math.max(day.focus ? 6 : 2, (day.focus / m) * 100)}%`, background: day === facts.best ? C.gold : day.focus ? C.stamp : C.ruleFaint }} />
                    </div>
                    <div style={{ fontSize: 10, color: C.inkSoft, marginTop: 3 }}>{day.dow[0]}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}

      {sec(1, "02 · Subject leaderboard",
        empty ? (
          <Empty>No subjects on the board yet.</Empty>
        ) : (
          <div>
            {leader.map((r, i) => (
              <div key={r.subject.id} className="rv-rise" style={{ animationDelay: `${i * 0.07}s`, display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
                <span style={{ fontFamily: DISP, fontSize: 22, fontWeight: 600, width: 26, color: i === 0 ? C.gold : C.inkSoft }}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: i === 0 ? 600 : 400 }}>
                      {r.subject.name}
                      {i === 0 && " 👑"}
                    </span>
                    <b style={{ whiteSpace: "nowrap" }}>{fmtMin(r.min)}</b>
                  </div>
                  <div style={{ height: 10, background: C.paperDeep, marginTop: 3 }}>
                    <div className="bar" style={{ width: `${(r.min / maxRow) * 100}%`, height: "100%", background: r.subject.color }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {sec(2, "03 · Highlights",
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 12 }}>
            <Tile k="Power day" v={facts.best ? facts.best.dow : "—"} s={facts.best ? fmtMin(facts.best.focus) : "nothing yet"} />
            <Tile k="Longest block" v={facts.longest ? fmtShort(facts.longest.minutes) : "—"} s={facts.longest ? facts.longest.subject.name : "nothing yet"} color={facts.longest?.subject.color} />
            <Tile k="Review streak" v={streak ? `🔥 ${streak}` : "0"} s={streak === 1 ? "day" : "days"} />
            <Tile k="Avg mood" v={moodW ? MOODS[Math.round(moodW.avg) - 1].emoji + " " + moodW.avg.toFixed(1) : "—"} s={moodW ? `from ${moodW.n} daily review${moodW.n === 1 ? "" : "s"}` : "no daily reviews yet"} />
          </div>
          <Facts list={facts.funFacts} />
        </div>
      )}

      {sec(3, "04 · Your call",
        <div>
          <div style={{ ...label, color: C.ink, marginBottom: 6 }}>Week rating</div>
          <div style={{ display: "flex", gap: 4 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className="rv-tap"
                data-testid={`week-rating-${n}`}
                aria-label={`${n} star${n === 1 ? "" : "s"}`}
                aria-pressed={d.rating === n}
                disabled={readonly}
                onClick={() => setD({ ...d, rating: n })}
                style={{ background: "none", border: "none", cursor: readonly ? "default" : "pointer", fontSize: 36, lineHeight: 1, padding: "2px 2px", color: n <= (d.rating || 0) ? C.gold : C.ruleFaint, opacity: 1 }}
              >
                ★
              </button>
            ))}
          </div>

          <div style={{ ...label, color: C.ink, margin: "18px 0 6px" }}>Biggest win</div>
          {readonly ? (
            <div style={{ fontSize: 14 }}>{d.win || <span style={note}>—</span>}</div>
          ) : (
            <>
              {facts.topBlocks.length > 0 && (
                <div style={{ display: "grid", gap: 6 }}>
                  {facts.topBlocks.map((e) => {
                    const s = subjectOf(idx, e);
                    const on = d.winEntryId === e.id;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        className="rv-tap"
                        data-testid={`win-${e.id}`}
                        aria-pressed={on}
                        onClick={() => setD({ ...d, winEntryId: on ? null : e.id, win: on ? "" : blockLabel(e) })}
                        style={{ textAlign: "left", cursor: "pointer", fontFamily: MONO, fontSize: 12, borderStyle: "solid", borderWidth: "1.5px 1.5px 1.5px 6px", borderColor: `${on ? s.color : C.rule} ${on ? s.color : C.rule} ${on ? s.color : C.rule} ${s.color}`, background: on ? s.color : C.card, color: on ? C.paper : C.ink, padding: "8px 10px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                      >
                        {on ? "🏅 " : ""}
                        {blockLabel(e)}
                      </button>
                    );
                  })}
                </div>
              )}
              {typing || (d.win && !d.winEntryId) ? (
                <input
                  data-testid="week-win-text"
                  autoFocus={typing}
                  maxLength={140}
                  value={d.winEntryId ? "" : d.win}
                  onChange={(e) => setD({ ...d, win: e.target.value, winEntryId: null })}
                  placeholder="in your own words (optional)"
                  style={{ ...input, marginTop: 8 }}
                />
              ) : (
                <button type="button" style={{ ...linkBtn, marginTop: 8 }} onClick={() => setTyping(true)}>
                  + type my own
                </button>
              )}
            </>
          )}

          <div style={{ ...label, color: C.ink, margin: "18px 0 6px" }}>Next week I'll prioritise <span style={{ color: C.inkSoft }}>(pick up to 3)</span></div>
          <div style={chipGrid}>
            {subjects
              .filter((s) => s.active || (d.priorities || []).includes(s.id))
              .filter((s) => !readonly || (d.priorities || []).includes(s.id))
              .map((s) => {
                const i = (d.priorities || []).indexOf(s.id);
                return <SubjectChip key={s.id} s={s} on={i >= 0} testId={`priority-${s.id}`} sub={i >= 0 ? `priority #${i + 1}` : null} onClick={() => !readonly && togglePri(s.id)} />;
              })}
          </div>
          {readonly && !(d.priorities || []).length && <div style={note}>—</div>}
        </div>
      )}

      {sec(4, "05 · Filed",
        <div style={{ textAlign: "center", padding: "10px 0 4px" }}>
          {readonly ? (
            <>
              <Stamp text="Week filed ✓" color={C.forest} rot={-2.5} size={30} />
              <div style={{ display: "flex", justifyContent: "center", gap: 3, marginTop: 16, fontSize: 22, color: C.gold }}>
                {d.rating ? "★".repeat(d.rating) + "☆".repeat(5 - d.rating) : ""}
              </div>
              <div style={{ ...note, marginTop: 6, fontSize: 12 }}>
                {facts.blocks ? `${fmtMin(facts.study)} study · ${fmtMin(facts.focus)} focus. See you next week.` : "A quiet one. Next week's a fresh page."}
              </div>
              <button type="button" data-testid="review-edit" style={{ ...linkBtn, marginTop: 12 }} onClick={() => { setEditing(true); setShown(4); }}>
                edit
              </button>
            </>
          ) : (
            <>
              <div style={{ fontSize: 13, marginBottom: 12 }}>That's the week. Stamp it?</div>
              <button type="button" data-testid="review-next" style={{ ...btn(C.stamp, C.paper), padding: "14px 26px", fontSize: 14 }} onClick={save}>
                File the week ✓
              </button>
            </>
          )}
        </div>
      )}

      {editing && shown < 5 && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
          <span style={note}>{shown} / 5</span>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {saved && (
              <button type="button" style={{ ...linkBtn, color: C.inkSoft }} onClick={() => { setEditing(false); setShown(5); setD({ rating: 0, win: "", winEntryId: null, priorities: [], ...saved }); }}>
                cancel
              </button>
            )}
            <button type="button" data-testid="review-next" style={btn(C.ink, C.paper)} onClick={() => setShown((n) => Math.min(5, n + 1))}>
              next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ k, v, s, color }) {
  return (
    <div style={{ borderTop: `2px solid ${color || C.ink}`, paddingTop: 6, minWidth: 0 }}>
      <div style={label}>{k}</div>
      <div style={{ fontFamily: DISP, fontSize: 24, fontWeight: 600, lineHeight: 1.15, color: color || C.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v}</div>
      <div style={{ ...note, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s}</div>
    </div>
  );
}

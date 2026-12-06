import React, { useEffect, useMemo, useRef, useState } from "react";
import { C, DISP, MONO, btn, ghostBtn, h2, input, label, linkBtn, note } from "../theme";
import { fmtDay, fmtMin, shiftKey, todayKey } from "../lib/dates";
import { subjectIndex } from "../lib/subjects";
import {
  KINDS,
  addDeadline,
  clearNote,
  countdownLabel,
  isPlanEmpty,
  planFrom,
  removeDeadline,
  setTarget,
  targetProgress,
  toggleDone,
  updateDeadline,
  upcoming,
  withPlan,
} from "../lib/plan";

/*
  COMING UP on Today: a note from Claude, the next deadlines/exams, and this
  week's study targets. Everything here is editable with taps; the same data
  can be written from outside (see src/lib/plan.js for the JSON contract).
*/

const MAX_ROWS = 6;
const HIDE_DONE_AFTER_MS = 2500;

// "45m", "1h 10m"
const shortMin = (m) => (Math.round(m) < 60 ? `${Math.round(m)}m` : fmtMin(m).replace(" 00m", "h").replace("hh", "h"));

const urgency = (daysLeft) => (daysLeft <= 2 ? C.red : daysLeft <= 7 ? C.gold : C.inkSoft);

const STATUS = {
  done: ["done ✓", C.forest],
  ahead: ["ahead", C.forest],
  on: ["on pace", C.stamp],
  behind: ["behind", C.red],
};

const chip = (color) => ({
  fontFamily: DISP,
  fontSize: 10,
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  color,
  border: `1px solid ${color}`,
  padding: "0 5px",
  lineHeight: "15px",
  whiteSpace: "nowrap",
  flexShrink: 0,
});

const smallBtn = { ...ghostBtn(), padding: "6px 12px", fontSize: 11 };

export default function PlanPanel({ entries, subjects, settings, updateSettings }) {
  const today = todayKey();
  const plan = useMemo(() => planFrom(settings, subjects), [settings, subjects]);
  const idx = useMemo(() => subjectIndex(subjects), [subjects]);
  const change = (fn) => updateSettings((s) => withPlan(s, fn, subjects));

  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState(null); // null | "new" | deadline id
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [lingering, setLingering] = useState({}); // ids just ticked done, still shown struck through
  const timers = useRef({});
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const list = useMemo(() => upcoming(plan, today, 21, { includeDone: true }), [plan, today]);
  const visible = list.filter((d) => !d.done || showDone || lingering[d.id]);
  const shown = showAll ? visible : visible.slice(0, MAX_ROWS);
  const doneCount = list.filter((d) => d.done).length;
  const later = plan.deadlines.filter((d) => !d.done && d.date > shiftKey(today, 21)).length;

  const progress = useMemo(() => targetProgress(entries, subjects, plan, today), [entries, subjects, plan, today]);

  const tick = (d) => {
    const nowDone = !d.done;
    change((p) => toggleDone(p, d.id));
    clearTimeout(timers.current[d.id]);
    if (nowDone) {
      setLingering((l) => ({ ...l, [d.id]: true }));
      timers.current[d.id] = setTimeout(() => setLingering(({ [d.id]: _x, ...rest }) => rest), HIDE_DONE_AFTER_MS);
    } else setLingering(({ [d.id]: _x, ...rest }) => rest);
  };

  const empty = isPlanEmpty(plan);

  /* ---------- compact empty state ---------- */
  if (empty && !editing && !targetsOpen) {
    return (
      <div data-testid="plan-panel" style={{ padding: "12px 20px", borderBottom: `2px solid ${C.ink}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px 14px", flexWrap: "wrap" }}>
          <div style={{ ...h2, fontSize: 15 }}>COMING UP</div>
          <div style={{ ...note, flex: "1 1 160px" }}>Nothing planned yet — add an exam or deadline, or set a weekly goal.</div>
          <div style={{ display: "flex", gap: 14 }}>
            <button data-testid="deadline-add" style={linkBtn} onClick={() => setEditing("new")}>
              + add a deadline
            </button>
            <button data-testid="targets-toggle" style={linkBtn} onClick={() => setTargetsOpen(true)}>
              set weekly targets
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="plan-panel" style={{ padding: "18px 20px", borderBottom: `2px solid ${C.ink}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <div style={h2}>COMING UP</div>
        {editing !== "new" && (
          <button data-testid="deadline-add" style={linkBtn} onClick={() => setEditing("new")}>
            + add
          </button>
        )}
      </div>

      {plan.note && <NoteCard note={plan.note} onDismiss={() => change(clearNote)} />}

      {/* ---------- deadlines ---------- */}
      <div style={{ marginTop: 12 }}>
        {editing === "new" && (
          <DeadlineForm
            subjects={subjects}
            initial={{ title: "", subject: "", date: shiftKey(today, 7), kind: "deadline", time: "" }}
            onSave={(d) => {
              change((p) => addDeadline(p, d));
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
        {shown.map((d) =>
          editing === d.id ? (
            <DeadlineForm
              key={d.id}
              subjects={subjects}
              initial={{ title: d.title, subject: d.subject || "", date: d.date, kind: d.kind, time: d.time || "" }}
              onSave={(patch) => {
                change((p) => updateDeadline(p, d.id, patch));
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
              onDelete={() => {
                change((p) => removeDeadline(p, d.id));
                setEditing(null);
              }}
            />
          ) : (
            <DeadlineRow
              key={d.id}
              d={d}
              subject={d.subject ? idx[d.subject] : null}
              onTick={() => tick(d)}
              onEdit={() => setEditing(d.id)}
              onDelete={() => change((p) => removeDeadline(p, d.id))}
            />
          )
        )}
        {visible.length === 0 && editing !== "new" && (
          <div style={{ ...note, padding: "4px 0" }}>
            {plan.deadlines.length ? "Nothing due in the next three weeks." : "No deadlines yet."}{" "}
            {!plan.deadlines.length && (
              <button style={linkBtn} onClick={() => setEditing("new")}>
                + add a deadline
              </button>
            )}
          </div>
        )}
        {(visible.length > MAX_ROWS || doneCount > 0 || later > 0) && (
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 6, ...note }}>
            {visible.length > MAX_ROWS && (
              <button style={linkBtn} onClick={() => setShowAll((v) => !v)}>
                {showAll ? "show fewer" : `show all ${visible.length}`}
              </button>
            )}
            {doneCount > 0 && (
              <button style={{ ...linkBtn, color: C.inkSoft }} onClick={() => setShowDone((v) => !v)}>
                {showDone ? "hide done" : `show done (${doneCount})`}
              </button>
            )}
            {later > 0 && <span>+{later} later</span>}
          </div>
        )}
      </div>

      {/* ---------- weekly targets ---------- */}
      <div style={{ marginTop: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <div style={{ ...label, color: C.stamp }}>This week's targets</div>
          <button data-testid="targets-toggle" aria-expanded={targetsOpen} style={linkBtn} onClick={() => setTargetsOpen((v) => !v)}>
            {targetsOpen ? "done" : progress.length ? "set targets" : "set weekly targets"}
          </button>
        </div>
        {!targetsOpen && progress.length === 0 && <div style={{ ...note, marginTop: 4 }}>No weekly targets. Set hours per subject to see your pace.</div>}
        {!targetsOpen && progress.map((r) => <TargetBar key={r.subject.id} r={r} />)}
        {targetsOpen && <TargetEditor subjects={subjects} targets={plan.targets} onSet={(id, h) => change((p) => setTarget(p, id, h))} />}
      </div>
    </div>
  );
}

/* ---------- pieces ---------- */

function NoteCard({ note: n, onDismiss }) {
  const when = n.at ? new Date(n.at) : null;
  return (
    <div
      data-testid="plan-note"
      style={{
        marginTop: 12,
        border: `1.5px solid ${C.stamp}`,
        outline: `1px solid ${C.stamp}`,
        outlineOffset: 2,
        background: C.card,
        padding: "9px 30px 10px 12px",
        position: "relative",
      }}
    >
      <div style={{ ...label, color: C.stamp, fontSize: 10 }}>
        note from {n.from || "Claude"}
        {when && !Number.isNaN(when.getTime()) && <span style={{ letterSpacing: "0.06em", textTransform: "none" }}> · {when.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>}
      </div>
      <div style={{ fontSize: 13, lineHeight: 1.5, marginTop: 3, color: C.ink, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{n.text}</div>
      <button
        aria-label="Dismiss note"
        title="Dismiss note"
        onClick={onDismiss}
        style={{ position: "absolute", top: 4, right: 4, background: "none", border: "none", cursor: "pointer", color: C.stamp, fontSize: 16, lineHeight: 1, padding: 6 }}
      >
        ×
      </button>
    </div>
  );
}

function DeadlineRow({ d, subject, onTick, onEdit, onDelete }) {
  const color = subject?.color || C.rule;
  const u = d.done ? C.inkSoft : urgency(d.daysLeft);
  return (
    <div
      data-testid="deadline-row"
      data-done={d.done ? "true" : "false"}
      style={{ display: "flex", alignItems: "stretch", gap: 10, borderBottom: `1px solid ${C.ruleFaint}`, padding: "7px 0", opacity: d.done ? 0.55 : 1 }}
    >
      <span style={{ width: 5, background: color, flexShrink: 0 }} />
      <button
        role="checkbox"
        aria-checked={d.done}
        aria-label={d.done ? `Mark "${d.title}" not done` : `Mark "${d.title}" done`}
        onClick={onTick}
        style={{
          width: 22,
          height: 22,
          flexShrink: 0,
          alignSelf: "center",
          border: `1.5px solid ${C.ink}`,
          background: d.done ? C.ink : "transparent",
          color: C.paper,
          cursor: "pointer",
          padding: 0,
          fontSize: 13,
          lineHeight: "19px",
        }}
      >
        {d.done ? "✓" : ""}
      </button>
      <button onClick={onEdit} title="Edit" style={{ flex: 1, minWidth: 0, textAlign: "left", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: MONO, color: C.ink }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: d.done ? "line-through" : "none" }}>{d.title}</span>
          {d.kind !== "deadline" && <span style={chip(d.kind === "exam" ? C.red : C.inkSoft)}>{d.kind}</span>}
        </div>
        <div style={{ fontSize: 11, marginTop: 2, color: C.inkSoft, display: "flex", gap: 6, flexWrap: "wrap" }}>
          <span>
            {fmtDay(d.date)}
            {d.time ? ` ${d.time}` : ""}
          </span>
          <span style={{ color: u, fontWeight: d.daysLeft <= 7 && !d.done ? 700 : 400 }}>· {countdownLabel(d.daysLeft)}</span>
          {subject && <span style={{ color: subject.color }}>· {subject.name}</span>}
        </div>
      </button>
      <button
        aria-label={`Delete "${d.title}"`}
        title="Delete"
        onClick={onDelete}
        style={{ background: "none", border: "none", cursor: "pointer", color: C.inkSoft, fontSize: 17, padding: "0 4px", alignSelf: "center" }}
      >
        ×
      </button>
    </div>
  );
}

function DeadlineForm({ subjects, initial, onSave, onCancel, onDelete }) {
  const [f, setF] = useState(initial);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const ok = f.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(f.date);
  const save = () => ok && onSave({ ...f, title: f.title.trim(), subject: f.subject || null });
  const choices = subjects.filter((s) => s.active || s.id === initial.subject);
  const sel = { ...input, padding: "6px 0", cursor: "pointer" };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
      style={{ border: `1.5px solid ${C.ink}`, background: C.card, padding: "10px 12px 12px", margin: "4px 0 8px" }}
    >
      <input
        data-testid="deadline-title"
        autoFocus
        placeholder="What's due? e.g. Stats midterm"
        value={f.title}
        onChange={set("title")}
        style={{ ...input, fontSize: 14 }}
      />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: "8px 12px", marginTop: 8 }}>
        <label style={{ minWidth: 0 }}>
          <div style={{ ...label, fontSize: 10 }}>Date</div>
          <input data-testid="deadline-date" type="date" value={f.date} onChange={set("date")} style={{ ...input, minWidth: 0 }} />
        </label>
        <label style={{ minWidth: 0 }}>
          <div style={{ ...label, fontSize: 10 }}>Subject</div>
          <select data-testid="deadline-subject" value={f.subject} onChange={set("subject")} style={sel}>
            <option value="">none</option>
            {choices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div style={{ ...label, fontSize: 10, marginTop: 10 }}>Kind</div>
      <div role="radiogroup" aria-label="Kind" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={f.kind === k}
            data-testid={`deadline-kind-${k}`}
            onClick={() => setF((x) => ({ ...x, kind: k }))}
            style={{ ...btn(f.kind === k ? C.ink : "transparent", f.kind === k ? C.paper : C.ink), border: `1px solid ${C.ink}`, padding: "5px 10px", fontSize: 11 }}
          >
            {k}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12, flexWrap: "wrap" }}>
        <button data-testid="deadline-save" type="submit" disabled={!ok} style={{ ...btn(ok ? C.ink : C.rule, C.paper), padding: "8px 16px", cursor: ok ? "pointer" : "default" }}>
          Save
        </button>
        <button type="button" style={{ ...linkBtn, color: C.inkSoft }} onClick={onCancel}>
          cancel
        </button>
        {onDelete && (
          <button type="button" style={{ ...linkBtn, color: C.red, marginLeft: "auto" }} onClick={onDelete}>
            delete
          </button>
        )}
      </div>
    </form>
  );
}

function TargetBar({ r }) {
  const max = Math.max(r.targetMin, r.doneMin) || 1;
  const [word, color] = STATUS[r.status];
  const hint = r.status === "behind" ? ` · ~${shortMin(r.perDayMin)}/day to make it` : "";
  return (
    <div data-testid={`target-${r.subject.id}`} data-status={r.status} style={{ padding: "6px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, alignItems: "baseline" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          <span style={{ width: 10, height: 10, background: r.subject.color, flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.subject.name}</span>
        </span>
        <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>
          {fmtMin(r.doneMin)}
          <span style={{ fontWeight: 400, color: C.inkSoft }}> / {r.targetMin / 60}h</span>
        </span>
      </div>
      <div style={{ position: "relative", height: 9, background: C.paperDeep, marginTop: 4, border: `1px solid ${C.ruleFaint}` }}>
        <div className="bar" style={{ width: `${Math.min(100, (r.doneMin / max) * 100)}%`, height: "100%", background: r.subject.color }} />
        {r.doneMin > r.targetMin && <div style={{ position: "absolute", top: -3, bottom: -3, left: `calc(${(r.targetMin / max) * 100}% - 1px)`, borderLeft: `2px solid ${C.ink}` }} />}
        {r.status !== "done" && (
          <div title="Where an even pace says you'd be by today" style={{ position: "absolute", top: -4, bottom: -4, left: `${(r.paceMin / max) * 100}%`, borderLeft: `2px dashed ${C.ink}` }} />
        )}
      </div>
      <div style={{ fontSize: 11, marginTop: 3, color: C.inkSoft }}>
        <span style={{ fontFamily: DISP, letterSpacing: "0.12em", textTransform: "uppercase", color, fontWeight: 600 }}>{word}</span>
        {r.status !== "done" && ` · ${shortMin(r.leftMin)} to go${hint}`}
      </div>
    </div>
  );
}

function Stepper({ s, hours, onSet, small }) {
  const sz = small ? 30 : 36;
  const b = {
    width: sz,
    height: sz,
    border: `1.5px solid ${C.ink}`,
    background: "transparent",
    color: C.ink,
    fontFamily: DISP,
    fontSize: small ? 16 : 19,
    lineHeight: 1,
    cursor: "pointer",
    padding: 0,
    flexShrink: 0,
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: small ? "4px 0" : "6px 0", borderBottom: `1px solid ${C.ruleFaint}` }}>
      <span style={{ width: small ? 8 : 10, height: small ? 8 : 10, background: s.color, flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: small ? 12 : 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: hours ? C.ink : C.inkSoft }}>{s.name}</span>
      <button data-testid={`target-minus-${s.id}`} aria-label={`Less ${s.name}`} disabled={!hours} onClick={() => onSet(s.id, Math.max(0, hours - 0.5))} style={{ ...b, opacity: hours ? 1 : 0.35, cursor: hours ? "pointer" : "default" }}>
        −
      </button>
      <span
        data-testid={`target-value-${s.id}`}
        style={{ width: 46, textAlign: "center", fontFamily: DISP, fontSize: small ? 14 : 16, fontWeight: 600, color: hours ? C.ink : C.inkSoft, flexShrink: 0 }}
      >
        {hours ? `${hours} h` : "—"}
      </span>
      <button data-testid={`target-plus-${s.id}`} aria-label={`More ${s.name}`} onClick={() => onSet(s.id, hours + 0.5)} style={b}>
        +
      </button>
    </div>
  );
}

function TargetEditor({ subjects, targets, onSet }) {
  const shown = subjects.filter((s) => s.active || targets[s.id]);
  const study = shown.filter((s) => s.kind === "study");
  const other = shown.filter((s) => s.kind !== "study");
  const total = Object.values(targets).reduce((a, b) => a + b, 0);
  return (
    <div data-testid="targets-editor" style={{ marginTop: 6 }}>
      <div style={{ ...note, marginBottom: 4 }}>Hours per week (Mon–Sun). Tap − to 0 to drop a target.</div>
      {study.map((s) => (
        <Stepper key={s.id} s={s} hours={targets[s.id] || 0} onSet={onSet} />
      ))}
      {other.length > 0 && (
        <>
          <div style={{ ...label, fontSize: 10, marginTop: 12 }}>Other focus</div>
          {other.map((s) => (
            <Stepper key={s.id} s={s} hours={targets[s.id] || 0} onSet={onSet} small />
          ))}
        </>
      )}
      <div style={{ ...note, marginTop: 8 }}>{total ? `${total} h a week in total — about ${shortMin((total * 60) / 7)} a day.` : "No targets set."}</div>
    </div>
  );
}

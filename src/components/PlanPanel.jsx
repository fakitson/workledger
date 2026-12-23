import React, { useEffect, useMemo, useRef, useState } from "react";
import { C, FONT, btn, ghostBtn, h2, input, label, linkBtn, note } from "../theme";
import { fmtDay, dur, shiftKey, todayKey } from "../lib/dates";
import { subjectIndex } from "../lib/subjects";
import {
  KINDS,
  addDeadline,
  clearNote,
  countdownLabel,
  isExam,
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
  Goals on Today: a note from Claude, a countdown to each exam, what's due next,
  and optional weekly hours per subject. Everything here is editable with taps; the same data
  can be written from outside (see src/lib/plan.js for the JSON contract).
*/

const MAX_ROWS = 4;
const HIDE_DONE_AFTER_MS = 2500;

// "45m", "1h 10m"
const shortMin = (m) => (Math.round(m) < 60 ? `${Math.round(m)}m` : dur(m).replace(" 00m", "h").replace("hh", "h"));

const STATUS = {
  done: ["done ✓", C.forest],
  ahead: ["ahead", C.forest],
  on: ["on pace", C.stamp],
  behind: ["behind", C.red],
};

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

  const exams = useMemo(
    () => upcoming(plan, today, 366, { overdueDays: 0 }).filter(isExam),
    [plan, today]
  );
  const list = useMemo(() => upcoming(plan, today, 21, { includeDone: true }).filter((d) => !isExam(d)), [plan, today]);
  const visible = list.filter((d) => !d.done || showDone || lingering[d.id]);
  const shown = showAll ? visible : visible.slice(0, MAX_ROWS);
  const doneCount = list.filter((d) => d.done).length;

  const progress = useMemo(() => targetProgress(entries, subjects, plan, today), [entries, subjects, plan, today]);

  const form = (d) => (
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
  );

  const tick = (d) => {
    const nowDone = !d.done;
    change((p) => toggleDone(p, d.id));
    clearTimeout(timers.current[d.id]);
    if (nowDone) {
      setLingering((l) => ({ ...l, [d.id]: true }));
      timers.current[d.id] = setTimeout(() => setLingering(({ [d.id]: _x, ...rest }) => rest), HIDE_DONE_AFTER_MS);
    } else setLingering(({ [d.id]: _x, ...rest }) => rest);
  };

  return (
    <section data-testid="plan-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <h2 style={{ ...h2, margin: 0 }}>Goals</h2>
        {editing !== "new" && (
          <button data-testid="deadline-add" style={linkBtn} onClick={() => setEditing("new")}>
            Add a goal
          </button>
        )}
      </div>

      {plan.note && <NoteCard note={plan.note} onDismiss={() => change(clearNote)} />}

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

      {exams.length > 0 && (
        <div data-testid="exams" style={{ marginTop: 18 }}>
          <div style={{ ...label, marginBottom: 2 }}>Exams</div>
          {exams.map((d) => (editing === d.id ? form(d) : <ExamRow key={d.id} d={d} subject={d.subject ? idx[d.subject] : null} onEdit={() => setEditing(d.id)} />))}
        </div>
      )}

      <div style={{ marginTop: 22 }}>
        {shown.length > 0 && <div style={{ ...label, marginBottom: 2 }}>To do</div>}
        {shown.map((d) =>
          editing === d.id ? form(d) : <DeadlineRow key={d.id} d={d} subject={d.subject ? idx[d.subject] : null} onTick={() => tick(d)} onEdit={() => setEditing(d.id)} />
        )}
        {visible.length === 0 && exams.length === 0 && editing !== "new" && (
          <div style={note}>{plan.deadlines.length ? "Nothing due in the next three weeks." : "Add an exam or something you want to finish."}</div>
        )}
        {(visible.length > MAX_ROWS || doneCount > 0) && (
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 12 }}>
            {visible.length > MAX_ROWS && (
              <button style={linkBtn} onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Show fewer" : `Show all ${visible.length}`}
              </button>
            )}
            {doneCount > 0 && (
              <button style={{ ...linkBtn, color: C.inkSoft }} onClick={() => setShowDone((v) => !v)}>
                {showDone ? "Hide done" : `Show done (${doneCount})`}
              </button>
            )}
          </div>
        )}
      </div>

      <div style={{ marginTop: 22 }}>
        {!targetsOpen && progress.map((r) => <TargetBar key={r.subject.id} r={r} />)}
        {targetsOpen && <TargetEditor subjects={subjects} targets={plan.targets} onSet={(id, h) => change((p) => setTarget(p, id, h))} />}
        <button data-testid="targets-toggle" aria-expanded={targetsOpen} style={{ ...linkBtn, marginTop: 6 }} onClick={() => setTargetsOpen((v) => !v)}>
          {targetsOpen ? "Done" : "Weekly hours per subject"}
        </button>
      </div>
    </section>
  );
}

/* ---------- pieces ---------- */

function NoteCard({ note: n, onDismiss }) {
  const [open, setOpen] = useState(false);
  const clamp = open ? {} : { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" };
  return (
    <div data-testid="plan-note" style={{ marginTop: 12, fontSize: 14, lineHeight: 1.5 }}>
      <div style={{ ...clamp, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{n.text}</div>
      <div style={{ display: "flex", gap: 16, marginTop: 4 }}>
        {n.text.length > 90 && (
          <button style={linkBtn} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? "Show less" : "Read the plan"}
          </button>
        )}
        <button aria-label="Dismiss note" style={{ ...linkBtn, color: C.inkSoft }} onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

const Dot = ({ color }) => <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 5, background: color, marginRight: 6 }} />;

function ExamRow({ d, subject, onEdit }) {
  const days = d.daysLeft === 0 ? "today" : d.daysLeft === 1 ? "tomorrow" : `${d.daysLeft} days`;
  return (
    <button data-testid="deadline-row" className="plain" title="Edit" onClick={onEdit} style={{ display: "flex", width: "100%", gap: 14, alignItems: "baseline", padding: "10px 0", borderBottom: `1px solid ${C.ruleFaint}`, textAlign: "left" }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>
          {subject && <Dot color={subject.color} />}
          {d.title.replace(/^\s*exam[\s:]+(?=\S)/i, "")}
        </span>
        <span style={{ ...note }}>
          {fmtDay(d.date)}
          {d.time ? `, ${d.time}` : ""}
        </span>
      </span>
      <span style={{ fontSize: 20, fontWeight: 600, whiteSpace: "nowrap", color: d.daysLeft <= 7 ? C.red : C.ink }}>{days}</span>
    </button>
  );
}

function DeadlineRow({ d, subject, onTick, onEdit }) {
  return (
    <div data-testid="deadline-row" data-done={d.done ? "true" : "false"} style={{ display: "flex", gap: 12, alignItems: "flex-start", borderBottom: `1px solid ${C.ruleFaint}`, padding: "10px 0", opacity: d.done ? 0.55 : 1 }}>
      <button
        role="checkbox"
        aria-checked={d.done}
        aria-label={d.done ? `Mark "${d.title}" not done` : `Mark "${d.title}" done`}
        onClick={onTick}
        style={{ width: 22, height: 22, flexShrink: 0, border: `1.5px solid ${d.done ? C.forest : C.shadow}`, borderRadius: 6, background: d.done ? C.forest : "transparent", color: C.card, cursor: "pointer", padding: 0, fontSize: 14, lineHeight: 1 }}
      >
        {d.done ? "✓" : ""}
      </button>
      <button onClick={onEdit} title="Edit" className="plain" style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
        <span style={{ display: "block", fontSize: 15, lineHeight: 1.4, textDecoration: d.done ? "line-through" : "none", overflowWrap: "anywhere" }}>{d.title}</span>
        <span style={{ ...note }}>
          {subject && (
            <>
              <Dot color={subject.color} />
              {subject.name},{" "}
            </>
          )}
          <span style={{ color: !d.done && d.daysLeft <= 2 ? C.red : C.inkSoft }}>
            {countdownLabel(d.daysLeft)}
            {d.time ? ` at ${d.time}` : ""}
          </span>
        </span>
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
      style={{ border: `1px solid ${C.rule}`, background: C.card, padding: "10px 12px 12px", margin: "4px 0 8px" }}
    >
      <input
        data-testid="deadline-title"
        autoFocus
        placeholder="What's due? e.g. Stats midterm"
        value={f.title}
        onChange={set("title")}
        style={{ ...input, fontSize: 15 }}
      />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: "8px 12px", marginTop: 8 }}>
        <label style={{ minWidth: 0 }}>
          <div style={{ ...label, fontSize: 12 }}>Date</div>
          <input data-testid="deadline-date" type="date" value={f.date} onChange={set("date")} style={{ ...input, minWidth: 0 }} />
        </label>
        <label style={{ minWidth: 0 }}>
          <div style={{ ...label, fontSize: 12 }}>Subject</div>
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
      <div style={{ ...label, fontSize: 12, marginTop: 10 }}>Kind</div>
      <div role="radiogroup" aria-label="Kind" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={f.kind === k}
            data-testid={`deadline-kind-${k}`}
            onClick={() => setF((x) => ({ ...x, kind: k }))}
            style={{ ...btn(f.kind === k ? C.ink : "transparent", f.kind === k ? C.paper : C.ink), border: `1px solid ${C.rule}`, padding: "5px 10px", fontSize: 13 }}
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
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14, alignItems: "baseline" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          <span style={{ width: 9, height: 9, borderRadius: 5, background: r.subject.color, flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.subject.name}</span>
        </span>
        <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>
          {dur(r.doneMin)}
          <span style={{ fontWeight: 400, color: C.inkSoft }}> / {r.targetMin / 60}h</span>
        </span>
      </div>
      <div style={{ position: "relative", height: 9, background: C.paperDeep, marginTop: 4, border: `1px solid ${C.ruleFaint}` }}>
        <div className="bar" style={{ width: `${Math.min(100, (r.doneMin / max) * 100)}%`, height: "100%", background: r.subject.color }} />
        {r.doneMin > r.targetMin && <div style={{ position: "absolute", top: -3, bottom: -3, left: `calc(${(r.targetMin / max) * 100}% - 1px)`, borderLeft: `1px solid ${C.rule}` }} />}
        {r.status !== "done" && (
          <div title="Where an even pace says you'd be by today" style={{ position: "absolute", top: -4, bottom: -4, left: `${(r.paceMin / max) * 100}%`, borderLeft: `1px dashed ${C.rule}` }} />
        )}
      </div>
      <div style={{ fontSize: 13, marginTop: 3, color: C.inkSoft }}>
        <span style={{ fontFamily: FONT, color, fontWeight: 600 }}>{word}</span>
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
    border: `1px solid ${C.rule}`,
    background: "transparent",
    color: C.ink,
    fontFamily: FONT,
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
        style={{ width: 46, textAlign: "center", fontFamily: FONT, fontSize: small ? 14 : 16, fontWeight: 600, color: hours ? C.ink : C.inkSoft, flexShrink: 0 }}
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
          <div style={{ ...label, fontSize: 12, marginTop: 12 }}>Other work</div>
          {other.map((s) => (
            <Stepper key={s.id} s={s} hours={targets[s.id] || 0} onSet={onSet} small />
          ))}
        </>
      )}
      <div style={{ ...note, marginTop: 8 }}>{total ? `${total} h a week in total — about ${shortMin((total * 60) / 7)} a day.` : "No targets set."}</div>
    </div>
  );
}

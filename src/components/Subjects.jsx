import React, { useState } from "react";
import { C, FONT, input, label, linkBtn, note } from "../theme";
import { dur } from "../lib/dates";
import { newSubject } from "../lib/subjects";

/* Colored square + name. */
export function SubjectTag({ subject, small = false }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FONT, fontSize: small ? 11 : 12, color: subject.color }}>
      <span style={{ width: small ? 8 : 10, height: small ? 8 : 10, borderRadius: 5, background: subject.color, flexShrink: 0 }} />
      {subject.name}
    </span>
  );
}

/** The subjects shown in a picker: active ones, plus the current value if it was archived. */
export const pickable = (subjects, value) => subjects.filter((s) => s.active || s.id === value);

/*
  One-tap subject picker: study subjects first, other work under them.
  `hotkeys` names the 1–9 shortcut in each option's tooltip.
*/
export function SubjectPicker({ subjects, value, onChange, minutesBy = null, hotkeys = false, compact = false, onSubjectsChange = null }) {
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(null); // "study" | "focus" | null
  const [name, setName] = useState("");
  const list = pickable(subjects, value);
  const study = list.filter((s) => s.kind === "study");
  const other = list.filter((s) => s.kind !== "study");
  const keyOf = (s) => (hotkeys ? list.indexOf(s) + 1 : null);

  const option = (s) => {
    const on = s.id === value;
    const k = keyOf(s);
    const min = minutesBy?.[s.id];
    return (
      <button
        key={s.id}
        type="button"
        role="radio"
        aria-checked={on}
        data-testid={`pick-${s.id}`}
        title={k && k <= 9 ? `Press ${k}` : undefined}
        onClick={() => (editing ? archive(s) : onChange(s.id))}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          cursor: "pointer",
          fontFamily: FONT,
          fontSize: 15,
          fontWeight: on ? 600 : 400,
          border: `1px solid ${on ? s.color : C.rule}`,
          borderRadius: 20,
          background: on ? s.color : C.card,
          color: on ? C.card : C.ink,
          padding: compact ? "6px 12px" : "9px 16px",
        }}
      >
        <span style={{ width: 9, height: 9, borderRadius: 5, background: on ? C.card : s.color, flexShrink: 0 }} />
        {s.name}
        {min ? <span style={{ fontWeight: 400, color: on ? C.card : C.inkSoft }}>{dur(min)}</span> : null}
        {editing && <span aria-hidden style={{ color: on ? C.card : C.red }}>×</span>}
      </button>
    );
  };

  function archive(s) {
    onSubjectsChange(subjects.map((x) => (x.id === s.id ? { ...x, active: false } : x)));
    if (s.id === value) onChange("");
  }
  function add() {
    const n = name.trim();
    if (!n || !adding) return;
    const existing = subjects.find((s) => s.name.toLowerCase() === n.toLowerCase());
    if (existing) {
      onSubjectsChange(subjects.map((x) => (x.id === existing.id ? { ...x, active: true } : x)));
      onChange(existing.id);
    } else {
      const s = newSubject(n, adding, subjects);
      onSubjectsChange([...subjects, s]);
      onChange(s.id);
    }
    setName("");
    setAdding(null);
  }
  const addChip = (kind) =>
    onSubjectsChange && editing ? (
      adding === kind ? (
        <span key="add" style={{ display: "inline-flex", gap: 8, alignItems: "center", border: `1px solid ${C.rule}`, borderRadius: 20, padding: "4px 12px", background: C.card, minWidth: 0 }}>
          <input
            autoFocus
            data-testid={`new-subject-${kind}`}
            aria-label={kind === "study" ? "New study subject" : "New kind of work"}
            style={{ ...input, width: 150, padding: "3px 2px" }}
            value={name}
            placeholder={kind === "study" ? "course name" : "e.g. Visa paperwork"}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
              if (e.key === "Escape") setAdding(null);
            }}
          />
          <button type="button" style={{ ...linkBtn }} onClick={add}>
            add
          </button>
          <button type="button" aria-label="cancel" style={{ ...linkBtn, color: C.inkSoft }} onClick={() => setAdding(null)}>
            ×
          </button>
        </span>
      ) : (
        <button
          key="add"
          type="button"
          data-testid={`add-subject-${kind}`}
          onClick={() => {
            setAdding(kind);
            setName("");
          }}
          style={{ border: `1px dashed ${C.shadow}`, borderRadius: 20, background: "transparent", color: C.inkSoft, cursor: "pointer", fontFamily: FONT, fontSize: 15, padding: "9px 16px" }}
        >
          + {kind === "study" ? "Course" : "NEW"}
        </button>
      )
    ) : null;

  const group = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };
  return (
    <div role="radiogroup" aria-label="Subject">
      <div style={group}>
        {study.map(option)}
        {addChip("study")}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "14px 0 8px" }}>
        <span style={label}>Other work, not study</span>
        {onSubjectsChange && (
          <button type="button" data-testid="edit-subjects" style={linkBtn} onClick={() => setEditing((x) => !x)}>
            {editing ? "Done" : "Edit list"}
          </button>
        )}
      </div>
      <div style={group}>
        {other.map(option)}
        {addChip("focus")}
      </div>
      {editing && <div style={{ ...note, marginTop: 10 }}>Tap one to archive it. Its history stays, and you can bring it back in settings.</div>}
    </div>
  );
}

/*
  Study time per subject for one period, with bars. Other work is listed under
  it and kept out of the total. `totals` comes from subjectTotals().
*/
export function SubjectBreakdown({ totals, subjects, emptyText = "Nothing logged yet.", testId, onPick = null }) {
  const rows = (study) => {
    const list = subjects
      .filter((s) => (s.kind === "study") === study)
      .map((s) => ({ s, min: totals.by[s.id]?.min || 0, blocks: totals.by[s.id]?.blocks || 0 }));
    // subjects not in the list any more (deleted ids)
    Object.values(totals.by).forEach((r) => {
      if (!subjects.some((s) => s.id === r.subject.id) && (r.subject.kind === "study") === study) list.push({ s: r.subject, min: r.min, blocks: r.blocks });
    });
    return list.filter((r) => r.min > 0).sort((a, b) => b.min - a.min);
  };
  const studyRows = rows(true);
  const otherRows = rows(false);
  const max = Math.max(1, ...studyRows.map((r) => r.min), ...otherRows.map((r) => r.min));

  const bar = (r) => {
    const body = (
      <>
        <span style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 15 }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.s.name}</span>
          <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>{dur(r.min)}</span>
        </span>
        <span style={{ display: "block", height: 8, borderRadius: 4, background: C.paperDeep, marginTop: 5 }}>
          <span className="bar" style={{ display: "block", width: `${(r.min / max) * 100}%`, height: "100%", borderRadius: 4, background: r.s.color }} />
        </span>
      </>
    );
    const style = { display: "block", width: "100%", textAlign: "left", padding: "7px 0" };
    return onPick ? (
      <button key={r.s.id} data-testid={`subject-total-${r.s.id}`} className="plain" title={`Open ${r.s.name}`} onClick={() => onPick(r.s.id)} style={style}>
        {body}
      </button>
    ) : (
      <div key={r.s.id} data-testid={`subject-total-${r.s.id}`} style={style}>
        {body}
      </div>
    );
  };

  return (
    <div data-testid={testId}>
      {studyRows.length ? studyRows.map(bar) : <div style={note}>{emptyText}</div>}
      {otherRows.length > 0 && (
        <>
          <div style={{ ...label, marginTop: 16 }}>Other work, not study</div>
          {otherRows.map(bar)}
        </>
      )}
    </div>
  );
}

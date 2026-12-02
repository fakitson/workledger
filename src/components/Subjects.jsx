import React, { useState } from "react";
import { C, DISP, label, note } from "../theme";
import { fmtMin } from "../lib/dates";
import { newSubject } from "../lib/subjects";
import { input, linkBtn } from "../theme";

/* Colored square + name. */
export function SubjectTag({ subject, small = false }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: DISP, fontSize: small ? 11 : 12, letterSpacing: "0.1em", textTransform: "uppercase", color: subject.color }}>
      <span style={{ width: small ? 8 : 10, height: small ? 8 : 10, background: subject.color, flexShrink: 0 }} />
      {subject.name}
    </span>
  );
}

/** The subjects shown in a picker: active ones, plus the current value if it was archived. */
export const pickable = (subjects, value) => subjects.filter((s) => s.active || s.id === value);

/*
  One-tap subject picker. Study subjects are big tiles, other focus is a row of
  smaller chips. `hotkeys` shows the 1–9 shortcut on each option.
*/
export function SubjectPicker({ subjects, value, onChange, minutesBy = null, hotkeys = false, compact = false, onSubjectsChange = null }) {
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(null); // "study" | "focus" | null
  const [name, setName] = useState("");
  const list = pickable(subjects, value);
  const study = list.filter((s) => s.kind === "study");
  const other = list.filter((s) => s.kind !== "study");
  const keyOf = (s) => (hotkeys ? list.indexOf(s) + 1 : null);

  const option = (s, big) => {
    const on = s.id === value;
    const k = keyOf(s);
    return (
      <button
        key={s.id}
        type="button"
        role="radio"
        aria-checked={on}
        data-testid={`pick-${s.id}`}
        onClick={() => (editing ? archive(s) : onChange(s.id))}
        style={{
          textAlign: "left",
          cursor: "pointer",
          fontFamily: "inherit",
          borderStyle: "solid",
          borderColor: on ? s.color : C.rule,
          borderWidth: on ? 2.5 : 1.5,
          borderLeftWidth: big ? 8 : 5,
          borderLeftColor: s.color,
          background: on ? s.color : C.card,
          color: on ? C.paper : C.ink,
          padding: big && !compact ? "12px 20px 10px 12px" : `7px ${k ? 20 : 10}px 7px 10px`,
          minWidth: 0,
          position: "relative",
        }}
      >
        <div style={{ fontFamily: DISP, fontSize: big && !compact ? 17 : 13, fontWeight: 600, letterSpacing: "0.04em", lineHeight: 1.15 }}>{s.name}</div>
        {minutesBy && (
          <div style={{ fontSize: 11, marginTop: 3, color: on ? C.paper : C.inkSoft, opacity: on ? 0.9 : 1 }}>
            {minutesBy[s.id] ? `${fmtMin(minutesBy[s.id])} today` : "not yet today"}
          </div>
        )}
        {editing && (
          <span aria-hidden style={{ position: "absolute", top: 2, right: 6, fontSize: 14, fontWeight: 600, color: on ? C.paper : C.red }}>
            ×
          </span>
        )}
        {!editing && k && k <= 9 && (
          <span aria-hidden style={{ position: "absolute", top: 4, right: 6, fontSize: 10, color: on ? C.paper : C.inkSoft, opacity: 0.8 }}>
            {k}
          </span>
        )}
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
    onSubjectsChange && !editing ? (
      adding === kind ? (
        <span key="add" style={{ display: "inline-flex", gap: 6, alignItems: "center", border: `1.5px dashed ${C.ink}`, padding: "4px 8px", background: C.card, minWidth: 0 }}>
          <input
            autoFocus
            data-testid={`new-subject-${kind}`}
            aria-label={kind === "study" ? "New study subject" : "New focus category"}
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
          style={{ border: `1.5px dashed ${C.rule}`, background: "transparent", color: C.inkSoft, cursor: "pointer", fontFamily: DISP, fontSize: 12, letterSpacing: "0.1em", padding: "7px 12px" }}
        >
          + {kind === "study" ? "COURSE" : "NEW"}
        </button>
      )
    ) : null;

  return (
    <div role="radiogroup" aria-label="Subject">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
        <div style={{ ...label, color: C.stamp }}>Study</div>
        {onSubjectsChange && (
          <button type="button" data-testid="edit-subjects" style={{ ...linkBtn, color: editing ? C.red : C.stamp }} onClick={() => setEditing((x) => !x)}>
            {editing ? "done" : "edit list"}
          </button>
        )}
      </div>
      {editing && <div style={{ fontSize: 11, color: C.red, marginBottom: 6 }}>Tap one to archive it. Its history stays; bring it back under settings.</div>}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit,minmax(${compact ? 130 : 150}px,1fr))`, gap: 8 }}>{study.map((s) => option(s, true))}</div>
      {onSubjectsChange && !editing && <div style={{ marginTop: 8 }}>{addChip("study")}</div>}
      <div style={{ ...label, marginTop: 12, marginBottom: 6 }}>Other focus</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "stretch" }}>
        {other.map((s) => option(s, false))}
        {addChip("focus")}
      </div>
    </div>
  );
}

/*
  Study time per subject and total focus for one period, with bars.
  `totals` comes from subjectTotals(); `extra` adds running minutes to a subject.
*/
export function SubjectBreakdown({ totals, subjects, extra = null, emptyText = "Nothing logged yet.", testId, onPick = null }) {
  const rows = (kind) => {
    const list = subjects
      .filter((s) => (kind === "study" ? s.kind === "study" : s.kind !== "study"))
      .map((s) => ({ s, min: (totals.by[s.id]?.min || 0) + (extra && extra.subject === s.id ? extra.min : 0), blocks: totals.by[s.id]?.blocks || 0 }))
      .filter((r) => r.min > 0 || (kind === "study" && r.s.active));
    // subjects not in the list (deleted ids)
    Object.values(totals.by).forEach((r) => {
      if (!subjects.some((s) => s.id === r.subject.id) && (kind === "study") === (r.subject.kind === "study")) list.push({ s: r.subject, min: r.min, blocks: r.blocks });
    });
    return list.sort((a, b) => b.min - a.min || (b.s.active ? 1 : 0) - (a.s.active ? 1 : 0));
  };
  const extraMin = extra?.min || 0;
  const extraStudy = extra && subjects.find((s) => s.id === extra.subject)?.kind === "study" ? extraMin : 0;
  const study = totals.study + extraStudy;
  const focus = totals.focus + extraMin;
  const studyRows = rows("study");
  const otherRows = rows("focus");
  const max = Math.max(1, ...studyRows.map((r) => r.min), ...otherRows.map((r) => r.min));

  const bar = (r) => (
    <div
      key={r.s.id}
      data-testid={`subject-total-${r.s.id}`}
      role={onPick ? "button" : undefined}
      tabIndex={onPick ? 0 : undefined}
      title={onPick ? `Open ${r.s.name}` : undefined}
      onClick={onPick ? () => onPick(r.s.id) : undefined}
      onKeyDown={onPick ? (e) => e.key === "Enter" && onPick(r.s.id) : undefined}
      style={{ padding: "5px 0", cursor: onPick ? "pointer" : "default" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          <span style={{ width: 10, height: 10, background: r.s.color, flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: r.min ? C.ink : C.inkSoft }}>{r.s.name}</span>
        </span>
        <span style={{ whiteSpace: "nowrap", fontWeight: 600, color: r.min ? C.ink : C.inkSoft }}>
          {fmtMin(r.min)}
          {r.blocks > 0 && <span style={{ fontWeight: 400, color: C.inkSoft, fontSize: 11 }}> · {r.blocks} block{r.blocks === 1 ? "" : "s"}</span>}
        </span>
      </div>
      <div style={{ height: 7, background: C.paperDeep, marginTop: 3 }}>
        <div className="bar" style={{ width: `${(r.min / max) * 100}%`, height: "100%", background: r.s.color }} />
      </div>
    </div>
  );

  return (
    <div data-testid={testId}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10, marginBottom: 12 }}>
        <div>
          <div style={label}>Study</div>
          <div data-testid={testId && `${testId}-study`} style={{ fontFamily: DISP, fontSize: 28, fontWeight: 600, color: C.stamp, lineHeight: 1.1 }}>
            {fmtMin(study)}
          </div>
          <div style={note}>{focus ? `${Math.round((study / focus) * 100)}% of your focus time` : "—"}</div>
        </div>
        <div>
          <div style={label}>Total focus</div>
          <div data-testid={testId && `${testId}-focus`} style={{ fontFamily: DISP, fontSize: 28, fontWeight: 600, lineHeight: 1.1 }}>
            {fmtMin(focus)}
          </div>
          <div style={note}>study + other focus{focus - study > 0 ? ` (${fmtMin(focus - study)} other)` : ""}</div>
        </div>
      </div>
      {focus === 0 && studyRows.every((r) => !r.min) ? <div style={{ ...note, marginBottom: 6 }}>{emptyText}</div> : null}
      <div style={{ ...label, color: C.stamp }}>Study by subject</div>
      {studyRows.map(bar)}
      {otherRows.length > 0 && (
        <>
          <div style={{ ...label, marginTop: 10 }}>Other focus</div>
          {otherRows.map(bar)}
        </>
      )}
    </div>
  );
}

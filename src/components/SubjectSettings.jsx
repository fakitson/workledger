import React, { useMemo, useState } from "react";
import { C, btn, ghostBtn, input, label, note } from "../theme";
import { dur } from "../lib/dates";
import { newSubject, subjectTotals } from "../lib/subjects";

/* Add, rename, archive subjects, and switch them between study and other focus. */
const arrow = { background: "none", border: "none", padding: "0 4px", fontSize: 11, lineHeight: 1.2, color: C.inkSoft, cursor: "pointer" };

export default function SubjectSettings({ subjects, entries, shown = entries, onChange }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("study");
  const totals = useMemo(() => subjectTotals(entries, subjects).by, [entries, subjects]);
  const visible = useMemo(() => subjectTotals(shown, subjects).by, [shown, subjects]);

  const patch = (id, p) => onChange(subjects.map((s) => (s.id === id ? { ...s, ...p } : s)));
  // swap with the neighbouring subject of the same kind (order = picker order and 1–9 keys)
  const move = (id, dir) => {
    const i = subjects.findIndex((x) => x.id === id);
    const kindOf = (x) => (x.kind === "study" ? "study" : "focus");
    let j = i + dir;
    while (j >= 0 && j < subjects.length && kindOf(subjects[j]) !== kindOf(subjects[i])) j += dir;
    if (j < 0 || j >= subjects.length) return;
    const next = [...subjects];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const remove = (id) => onChange(subjects.filter((s) => s.id !== id));
  const add = () => {
    const n = name.trim();
    if (!n) return;
    onChange([...subjects, newSubject(n, kind, subjects)]);
    setName("");
  };

  const row = (s, i, list) => {
    const used = totals[s.id]?.min || 0;
    return (
      <div key={s.id} data-testid={`subject-row-${s.id}`} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "6px 0", borderTop: `1px dashed ${C.ruleFaint}` }}>
        <span style={{ display: "inline-flex", flexDirection: "column" }}>
          <button aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => move(s.id, -1)} style={{ ...arrow, opacity: i === 0 ? 0.25 : 1 }}>
            ▲
          </button>
          <button aria-label={`Move ${s.name} down`} disabled={i === list.length - 1} onClick={() => move(s.id, 1)} style={{ ...arrow, opacity: i === list.length - 1 ? 0.25 : 1 }}>
            ▼
          </button>
        </span>
        <label title="Change colour" style={{ position: "relative", width: 22, height: 22, background: s.color, flexShrink: 0, cursor: "pointer", border: `1px solid ${C.rule}` }}>
          <input
            type="color"
            data-testid={`subject-color-${s.id}`}
            aria-label={`Colour of ${s.name}`}
            value={/^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#000000"}
            onChange={(e) => patch(s.id, { color: e.target.value })}
            style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", cursor: "pointer", border: "none", padding: 0 }}
          />
        </label>
        <input
          aria-label={`Name of ${s.name}`}
          style={{ ...input, flex: "1 1 160px", width: "auto", opacity: s.active ? 1 : 0.6 }}
          value={s.name}
          onChange={(e) => patch(s.id, { name: e.target.value })}
        />
        <span style={{ fontSize: 13, color: C.inkSoft, minWidth: 64 }}>{dur(visible[s.id]?.min || 0)}</span>
        <button style={{ ...ghostBtn(C.ink), padding: "4px 8px" }} onClick={() => patch(s.id, { kind: s.kind === "study" ? "focus" : "study" })}>
          {s.kind === "study" ? "Move to other work" : "Move to study"}
        </button>
        <button style={{ ...ghostBtn(s.active ? C.inkSoft : C.stamp), padding: "4px 8px" }} onClick={() => patch(s.id, { active: !s.active })}>
          {s.active ? "Archive" : "Bring back"}
        </button>
        {!used && (
          <button style={{ ...ghostBtn(C.red, C.red), padding: "4px 8px" }} onClick={() => remove(s.id)}>
            Delete
          </button>
        )}
      </div>
    );
  };

  const study = subjects.filter((s) => s.kind === "study");
  const other = subjects.filter((s) => s.kind !== "study");
  return (
    <div>
      <div style={{ ...label, color: C.ink }}>Subjects</div>
      <div style={{ ...note, marginTop: 4 }}>
        Only study subjects count toward your goal and totals. Other work is timed but kept apart. Archived ones keep their history but leave the quick picker.
      </div>
      <div style={{ ...label, marginTop: 12 }}>Study</div>
      {study.map(row)}
      <div style={{ ...label, marginTop: 12 }}>Other work</div>
      {other.map(row)}
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: 12 }}>
        <div style={{ flex: "1 1 180px" }}>
          <div style={label}>New subject</div>
          <input style={input} value={name} placeholder="e.g. Finance 101" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        </div>
        <select aria-label="New subject kind" style={{ ...input, width: 130 }} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="study">Study</option>
          <option value="focus">Other work</option>
        </select>
        <button style={{ ...btn(C.ink, C.paper), padding: "8px 14px" }} disabled={!name.trim()} onClick={add}>
          Add
        </button>
      </div>
    </div>
  );
}

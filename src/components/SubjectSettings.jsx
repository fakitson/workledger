import React, { useMemo, useState } from "react";
import { C, btn, ghostBtn, input, label, note } from "../theme";
import { fmtMin } from "../lib/dates";
import { subjectTotals } from "../lib/subjects";

const PALETTE = ["#2B4A7A", "#2F6B33", "#7B3F6E", "#8A6D1F", "#9C4A2A", "#1F6F78", "#5B4B8A", "#6B6B2A"];

const slug = (name, taken) => {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "subject";
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
};

/* Add, rename, archive subjects, and switch them between study and other focus. */
export default function SubjectSettings({ subjects, entries, onChange }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("study");
  const totals = useMemo(() => subjectTotals(entries, subjects).by, [entries, subjects]);

  const patch = (id, p) => onChange(subjects.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const remove = (id) => onChange(subjects.filter((s) => s.id !== id));
  const add = () => {
    const n = name.trim();
    if (!n) return;
    const taken = new Set(subjects.map((s) => s.id));
    const color = PALETTE[subjects.filter((s) => s.active).length % PALETTE.length];
    onChange([...subjects, { id: slug(n, taken), name: n, kind, color, active: true }]);
    setName("");
  };

  const row = (s) => {
    const used = totals[s.id]?.min || 0;
    return (
      <div key={s.id} data-testid={`subject-row-${s.id}`} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "6px 0", borderTop: `1px dashed ${C.ruleFaint}` }}>
        <span style={{ width: 12, height: 12, background: s.color, flexShrink: 0 }} />
        <input
          aria-label={`Name of ${s.name}`}
          style={{ ...input, flex: "1 1 160px", width: "auto", opacity: s.active ? 1 : 0.6 }}
          value={s.name}
          onChange={(e) => patch(s.id, { name: e.target.value })}
        />
        <span style={{ fontSize: 11, color: C.inkSoft, minWidth: 64 }}>{fmtMin(used)}</span>
        <button style={{ ...ghostBtn(C.ink), padding: "4px 8px" }} onClick={() => patch(s.id, { kind: s.kind === "study" ? "focus" : "study" })}>
          {s.kind === "study" ? "→ other focus" : "→ study"}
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
        Study subjects count toward study time; everything counts toward total focus. Archived ones keep their history but leave the quick picker.
      </div>
      <div style={{ ...label, marginTop: 12 }}>Study</div>
      {study.map(row)}
      <div style={{ ...label, marginTop: 12 }}>Other focus</div>
      {other.map(row)}
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: 12 }}>
        <div style={{ flex: "1 1 180px" }}>
          <div style={label}>New subject</div>
          <input style={input} value={name} placeholder="e.g. Finance 101" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        </div>
        <select aria-label="New subject kind" style={{ ...input, width: 130 }} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="study">Study</option>
          <option value="focus">Other focus</option>
        </select>
        <button style={{ ...btn(C.ink, C.paper), padding: "8px 14px" }} disabled={!name.trim()} onClick={add}>
          Add
        </button>
      </div>
    </div>
  );
}

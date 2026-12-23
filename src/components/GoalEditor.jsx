import React, { useState } from "react";
import { C, btn, ghostBtn, input, label, linkBtn, note } from "../theme";
import { fmtDay, shiftKey } from "../lib/dates";
import { breakDays, weeklyStudyOf } from "../lib/pace";

/* The study goal: hours a week, the day counting starts, and holidays that lower the target. */

const smallBtn = { ...ghostBtn(), padding: "6px 12px" };

export default function GoalEditor({ plan, today, change, hidden = 0 }) {
  const weekly = weeklyStudyOf(plan);
  const breaks = plan.breaks || [];
  const [draft, setDraft] = useState(null);
  const setBreaks = (list) => change((p) => ({ ...p, breaks: list }));

  return (
    <div data-testid="pace-editor" style={{ marginTop: 16, border: `1px solid ${C.rule}`, borderRadius: 12, background: C.card, padding: "16px 18px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <label htmlFor="pace-weekly" style={{ ...label, color: C.ink }}>
          Hours of study a week
        </label>
        <input
          id="pace-weekly"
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
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
        <label htmlFor="start-date" style={{ ...label, color: C.ink }}>
          Count from
        </label>
        <input
          id="start-date"
          data-testid="start-date"
          type="date"
          max={today}
          style={{ ...input, width: 160 }}
          value={plan.startDate || ""}
          onChange={(e) => {
            const v = e.target.value;
            change(({ startDate: _old, ...p }) => (v ? { ...p, startDate: v } : p));
          }}
        />
        {plan.startDate && (
          <button data-testid="start-clear" style={linkBtn} onClick={() => change(({ startDate: _old, ...p }) => p)}>
            Show everything
          </button>
        )}
        <span data-testid="start-hidden" style={{ ...note, flexBasis: "100%" }}>
          {hidden ? `${hidden} earlier block${hidden === 1 ? " is" : "s are"} hidden. Nothing is deleted.` : "Blocks before this day are hidden, never deleted."}
        </span>
      </div>

      <div style={{ ...label, color: C.ink, marginTop: 18 }}>Holidays and trips</div>
      <div style={{ ...note, marginBottom: 6 }}>These days use their own weekly hours. 0 means no goal.</div>
      {breaks.length === 0 && <div style={note}>None yet.</div>}
      {breaks.map((b) => (
        <div key={b.id} data-testid="pace-break-row" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "6px 0", borderBottom: `1px solid ${C.ruleFaint}`, opacity: b.to < today ? 0.55 : 1 }}>
          <span style={{ flex: "1 1 140px", fontSize: 14 }}>
            {b.label}
            {b.source === "calendar" && <span style={{ ...note, marginLeft: 6 }}>from calendar</span>}
          </span>
          <span style={{ fontSize: 13 }}>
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
          Add a holiday
        </button>
      )}
    </div>
  );
}

import React, { useState } from "react";
import { C, DISP, btn, ghostBtn, input, label } from "../theme";
import { isValidKey } from "../lib/dates";
import { SubjectPicker } from "./Subjects";

export default function DraftForm({ draft, setDraft, onCommit, money, subjects }) {
  const [err, setErr] = useState("");
  const minutes = Math.round(Number(draft.minutes)) || 0;
  const pay = minutes * (draft.mult || 1);

  const file = () => {
    if (!subjects.some((s) => s.id === draft.subject)) return setErr("Pick a subject.");
    if (!draft.output.trim()) return setErr("Write one line about what you got done, so future you knows what this time bought.");
    if (!isValidKey(draft.date)) return setErr("Pick a valid date.");
    if (minutes < 1) return setErr("Minutes must be at least 1.");
    setErr("");
    onCommit();
  };

  return (
    <div id="draft" style={{ padding: "18px 20px", borderBottom: `2px solid ${C.ink}`, background: C.paperDeep }}>
      {draft.suspect && (
        <div style={{ border: `1.5px solid ${C.red}`, padding: "10px 14px", marginBottom: 14, background: C.paper }}>
          <div style={{ fontFamily: DISP, fontSize: 13, letterSpacing: "0.1em", color: C.red }}>UNDER 5 MINUTES — ACCIDENTAL START?</div>
          <div style={{ fontSize: 12, color: C.inkSoft, marginTop: 4 }}>
            This block is {draft.minutes} min. Scrap it, or confirm below that it's real work you want on the record.
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
            <button style={btn(C.red, C.paper)} onClick={() => setDraft(null)}>
              Scrap it
            </button>
            <button style={ghostBtn(C.ink)} onClick={() => setDraft({ ...draft, suspect: false })}>
              It's real — keep it
            </button>
          </div>
        </div>
      )}
      {!draft.suspect && (
        <>
          <div style={{ ...label, color: C.ink, marginBottom: 12 }}>
            {draft.manual ? "Log a past block" : "Block finished — what did you get done?"}
            {draft.mode === "focus" && (
              <span style={{ color: draft.mult === 1.5 ? C.gold : C.red, marginLeft: 10 }}>
                {draft.mult === 1.5 ? "SPRINT FINISHED · 1.5×" : "SPRINT GIVEN UP · 0.5×"}
              </span>
            )}
            {draft.pauseCount > 0 && <span style={{ marginLeft: 10 }}>paused ×{draft.pauseCount}</span>}
          </div>
          <div style={{ marginBottom: 16 }}>
            <SubjectPicker compact subjects={subjects} value={draft.subject} onChange={(id) => setDraft({ ...draft, subject: id })} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 16 }}>
            <div>
              <div style={label}>Date</div>
              <input style={input} type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </div>
            {draft.manual && (
              <div>
                <div style={label}>Started at</div>
                <input style={input} type="time" value={draft.started} onChange={(e) => setDraft({ ...draft, started: e.target.value })} />
              </div>
            )}
            <div>
              <div style={label}>Minutes</div>
              <input style={input} type="number" min="1" value={draft.minutes} onChange={(e) => setDraft({ ...draft, minutes: e.target.value })} />
            </div>
            <div>
              <div style={label}>Topic · optional</div>
              <input style={input} value={draft.project} placeholder="e.g. Week 4 lecture" onChange={(e) => setDraft({ ...draft, project: e.target.value })} />
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <div style={label}>What you got done — one line</div>
            <input
              style={input}
              value={draft.output}
              placeholder="Finished T2 questions 1–4, notes on the CLT"
              onChange={(e) => setDraft({ ...draft, output: e.target.value })}
            />
          </div>
          <div style={{ marginTop: 14 }}>
            <div style={label}>Proof · optional</div>
            <input
              style={input}
              value={draft.evidence}
              placeholder="where the work lives: Notebook, a doc link, a submission"
              onChange={(e) => setDraft({ ...draft, evidence: e.target.value })}
            />
          </div>
          {err && <div style={{ fontSize: 12, color: C.red, marginTop: 12 }}>{err}</div>}
          <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center", flexWrap: "wrap" }}>
            <button style={btn(C.ink, C.paper)} onClick={file}>
              Save block
            </button>
            <button style={ghostBtn(C.inkSoft)} onClick={() => setDraft(null)}>
              Discard
            </button>
            <span style={{ fontSize: 11, color: draft.evidence.trim() ? C.stamp : C.red }}>
              {draft.evidence.trim()
                ? `Counts as verified · wallet +${money(pay)}${draft.mult !== 1 ? ` (${draft.mult}×)` : ""}`
                : "No proof: the time still counts, it just won't be verified or earn wallet money"}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

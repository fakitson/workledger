import React, { useEffect, useRef, useState } from "react";
import { C, DISP, btn, ghostBtn, input, label, linkBtn, note } from "../theme";
import { fmtMin, isValidKey } from "../lib/dates";
import { SubjectPicker } from "./Subjects";
import { MOODS as REVIEW_MOODS } from "../lib/reviews";

export const MOODS = REVIEW_MOODS.map((m) => ({ ...m, face: m.emoji }));

/*
  Closing a block. For a timed block it's one tap: pick a face and it saves.
  Everything else (note, proof, subject, minutes) hides behind "add details".
  Logging a past block shows the fields it needs up front.
*/
export default function DraftForm({ draft, setDraft, onCommit, money, subjects }) {
  const [err, setErr] = useState("");
  const [details, setDetails] = useState(!!draft.manual);
  const minutes = Math.round(Number(draft.minutes)) || 0;
  const subj = subjects.find((s) => s.id === draft.subject);

  const save = (extra = {}) => {
    if (!subjects.some((s) => s.id === draft.subject)) {
      setDetails(true);
      return setErr("Pick a subject.");
    }
    if (!isValidKey(draft.date)) return setErr("Pick a valid date.");
    if (minutes < 1) return setErr("Minutes must be at least 1.");
    setErr("");
    onCommit(extra);
  };
  const tapMood = (v) => {
    if (details) setDraft({ ...draft, mood: draft.mood === v ? undefined : v });
    else save({ mood: v });
  };
  // keyboard: 1–5 rate (and save), Enter saves without a rating
  const keyRef = useRef();
  keyRef.current = { tapMood, save, suspect: draft.suspect, details };
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || tag === "button") return;
      const k = keyRef.current;
      if (k.suspect) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= 5) {
        e.preventDefault();
        k.tapMood(n);
      } else if (e.key === "Enter" && !k.details) {
        e.preventDefault();
        k.save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div id="draft" style={{ padding: "18px 20px", borderBottom: `2px solid ${C.ink}`, background: C.paperDeep, borderLeft: `8px solid ${subj?.color || C.ink}` }}>
      {draft.suspect && (
        <div style={{ border: `1.5px solid ${C.red}`, padding: "10px 14px", marginBottom: 14, background: C.paper }}>
          <div style={{ fontFamily: DISP, fontSize: 13, letterSpacing: "0.1em", color: C.red }}>UNDER 5 MINUTES — ACCIDENTAL START?</div>
          <div style={{ fontSize: 12, color: C.inkSoft, marginTop: 4 }}>
            This block is {draft.minutes} min. Scrap it, or keep it if it was real.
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
            <div>
              <div style={{ ...label, color: C.ink }}>
                {draft.manual ? "Log a past block" : "Block done"}
                {draft.mode === "focus" && (
                  <span style={{ color: draft.mult === 1.5 ? C.gold : C.red, marginLeft: 10 }}>
                    {draft.mult === 1.5 ? "SPRINT FINISHED · 1.5×" : "SPRINT GIVEN UP · 0.5×"}
                  </span>
                )}
              </div>
              {!draft.manual && (
                <div data-testid="draft-headline" style={{ fontFamily: DISP, fontSize: 24, fontWeight: 600, marginTop: 2 }}>
                  {fmtMin(minutes)} of <span style={{ color: subj?.color }}>{subj?.name || "…"}</span>
                </div>
              )}
            </div>
            <button style={{ ...linkBtn, color: C.inkSoft }} onClick={() => setDraft(null)}>
              discard
            </button>
          </div>

          <div style={{ marginTop: 14 }}>
            <div style={label}>{details ? "How did it go? · optional" : "How did it go? Tap to save"}</div>
            <div role="group" aria-label="How did it go" style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              {MOODS.map((m) => {
                const on = draft.mood === m.v;
                return (
                  <button
                    key={m.v}
                    data-testid={`close-mood-${m.v}`}
                    aria-label={m.word}
                    aria-pressed={on}
                    onClick={() => tapMood(m.v)}
                    style={{
                      width: 58,
                      padding: "8px 0 6px",
                      cursor: "pointer",
                      background: on ? C.card : C.paper,
                      border: `${on ? 2.5 : 1.5}px solid ${on ? C.ink : C.rule}`,
                      fontFamily: "inherit",
                      color: C.ink,
                    }}
                  >
                    <div style={{ fontSize: 26, lineHeight: 1 }}>{m.face}</div>
                    <div style={{ fontSize: 10, color: C.inkSoft, marginTop: 4 }}>{m.word}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {!details ? (
            <div style={{ display: "flex", gap: 14, marginTop: 12, alignItems: "center", flexWrap: "wrap" }}>
              <button style={{ ...ghostBtn(C.ink), padding: "7px 14px" }} onClick={() => save()}>
                Save without rating
              </button>
              <button style={linkBtn} onClick={() => setDetails(true)}>
                + add a note or change details
              </button>
            </div>
          ) : (
            <>
              <div style={{ margin: "16px 0" }}>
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
                <div style={label}>Note · optional</div>
                <input
                  style={input}
                  value={draft.output}
                  placeholder="anything worth remembering, a word is fine"
                  onChange={(e) => setDraft({ ...draft, output: e.target.value })}
                />
              </div>
              <div style={{ marginTop: 14 }}>
                <div style={label}>Proof · optional</div>
                <input style={input} value={draft.evidence} placeholder="a link, or 'Notebook'" onChange={(e) => setDraft({ ...draft, evidence: e.target.value })} />
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center", flexWrap: "wrap" }}>
                <button style={btn(subj?.color || C.ink, C.paper)} onClick={() => save()}>
                  Save block
                </button>
                <span style={note}>Wallet +{money(minutes * (draft.mult || 1))}</span>
              </div>
            </>
          )}
          {err && <div style={{ fontSize: 12, color: C.red, marginTop: 12 }}>{err}</div>}
        </>
      )}
    </div>
  );
}

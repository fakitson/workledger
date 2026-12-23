import React, { useEffect } from "react";
import { C, FONT, btn, ghostBtn } from "../theme";
import { clockFmt } from "../lib/dates";
import { keepAwake } from "../lib/alerts";

/*
  Full-screen clock for a phone propped on the desk: huge digits, the subject,
  sprint progress, and the two buttons that matter. The screen stays on while it's open.
*/
export default function FocusView({ running, subject, elapsedSec, focusDone, focusLeft, pause, resume, stop, onClose }) {
  useEffect(() => {
    keepAwake(true);
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      if (running?.mode !== "focus") keepAwake(false);
    };
  }, []);

  const sprint = running.mode === "focus";
  const pct = sprint ? Math.min(100, (elapsedSec / (running.targetMin * 60)) * 100) : 0;
  const paused = !!running.pausedAt;
  const shown = sprint && !focusDone ? focusLeft : elapsedSec;

  return (
    <div
      data-testid="focus-view"
      role="dialog"
      aria-label="Focus view"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 30,
        background: C.paper,
        color: C.ink,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 20px max(24px, env(safe-area-inset-bottom))",
        borderTop: `10px solid ${subject.color}`,
      }}
    >
      <button aria-label="Close focus view" onClick={onClose} style={{ position: "absolute", top: 14, right: 16, background: "none", border: "none", color: C.inkSoft, fontSize: 26, cursor: "pointer" }}>
        ×
      </button>
      <div style={{ fontFamily: FONT, fontSize: 16, color: subject.color }}>{subject.name}</div>
      {running.project && running.project !== subject.name && <div style={{ fontSize: 15, color: C.inkSoft, marginTop: 4, textAlign: "center" }}>{running.project}</div>}
      <div
        data-testid="focus-clock"
        style={{
          fontFamily: FONT,
          fontWeight: 600,
          fontSize: "min(26vw, 30vh)",
          lineHeight: 1,
          
          marginTop: 16,
          color: paused ? C.inkSoft : C.ink,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {shown < 3600 ? clockFmt(shown).slice(3) : clockFmt(shown)}
      </div>
      <div style={{ fontFamily: FONT, fontSize: 14, color: sprint ? C.gold : C.inkSoft, marginTop: 10 }}>
        {paused ? "paused" : sprint ? (focusDone ? "sprint done · finish whenever" : `left of your ${running.targetMin} min sprint`) : subject.kind === "study" ? "studying" : "working"}
      </div>
      {sprint && (
        <div style={{ width: "min(520px, 80vw)", height: 8, background: C.paperDeep, marginTop: 18 }}>
          <div className="bar" style={{ width: `${pct}%`, height: "100%", background: subject.color }} />
        </div>
      )}
      <div style={{ display: "flex", gap: 12, marginTop: 34, flexWrap: "wrap", justifyContent: "center" }}>
        {!sprint &&
          (paused ? (
            <button style={{ ...btn(C.stamp, C.paper), padding: "12px 26px" }} onClick={resume}>
              Resume
            </button>
          ) : (
            <button style={{ ...ghostBtn(C.ink), padding: "12px 26px" }} onClick={pause}>
              Pause
            </button>
          ))}
        <button
          style={{ ...btn(focusDone ? C.gold : C.ink, C.paper), padding: "12px 26px" }}
          onClick={() => {
            onClose();
            stop();
          }}
        >
          {sprint ? (focusDone ? "Finish sprint" : "Give up sprint") : "Stop"}
        </button>
      </div>
    </div>
  );
}

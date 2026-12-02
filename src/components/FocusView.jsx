import React, { useEffect } from "react";
import { C, DISP, btn, ghostBtn } from "../theme";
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
      <div style={{ fontFamily: DISP, fontSize: 16, letterSpacing: "0.18em", textTransform: "uppercase", color: subject.color }}>{subject.name}</div>
      {running.project && running.project !== subject.name && <div style={{ fontSize: 14, color: C.inkSoft, marginTop: 4, textAlign: "center" }}>{running.project}</div>}
      <div
        data-testid="focus-clock"
        style={{
          fontFamily: DISP,
          fontWeight: 600,
          fontSize: "min(26vw, 30vh)",
          lineHeight: 1,
          letterSpacing: "0.02em",
          marginTop: 16,
          color: paused ? C.inkSoft : C.ink,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {shown < 3600 ? clockFmt(shown).slice(3) : clockFmt(shown)}
      </div>
      <div style={{ fontFamily: DISP, fontSize: 13, letterSpacing: "0.16em", color: sprint ? C.gold : C.inkSoft, marginTop: 10, textTransform: "uppercase" }}>
        {paused ? "paused" : sprint ? (focusDone ? "sprint done · finish whenever" : `left of your ${running.targetMin}′ sprint`) : "focusing"}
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

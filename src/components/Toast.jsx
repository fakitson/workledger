import React, { useEffect } from "react";
import { C, DISP, MONO } from "../theme";

/* A short confirmation pinned to the bottom of the screen, with an optional Undo. */
export default function Toast({ toast, onClose, ms = 6000 }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onClose, ms);
    return () => clearTimeout(t);
  }, [toast?.id]);
  if (!toast) return null;
  return (
    <div
      role="status"
      data-testid="toast"
      style={{
        position: "fixed",
        left: "50%",
        bottom: "max(16px, env(safe-area-inset-bottom))",
        transform: "translateX(-50%)",
        zIndex: 20,
        background: C.ink,
        color: C.paper,
        fontFamily: MONO,
        fontSize: 13,
        padding: "10px 12px 10px 16px",
        display: "flex",
        gap: 14,
        alignItems: "center",
        boxShadow: "0 6px 20px rgba(0,0,0,0.25)",
        maxWidth: "calc(100vw - 32px)",
      }}
    >
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{toast.text}</span>
      {toast.undo && (
        <button
          onClick={() => {
            toast.undo();
            onClose();
          }}
          style={{ fontFamily: DISP, letterSpacing: "0.14em", fontSize: 12, background: "none", border: `1px solid ${C.paper}`, color: C.paper, padding: "5px 10px", cursor: "pointer", flexShrink: 0 }}
        >
          UNDO
        </button>
      )}
    </div>
  );
}

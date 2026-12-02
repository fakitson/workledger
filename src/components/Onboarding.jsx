import React, { useState } from "react";
import { C, DISP, btn, h2, input, label, linkBtn, note } from "../theme";
import { DEFAULT_SUBJECTS, newSubject } from "../lib/subjects";

const FOCUS_IDEAS = ["Side project", "Job applications", "Admin & paperwork", "Reading", "Coding"];

/* First run: name your courses and anything else you focus on. Taps and a few words, then go. */
export default function Onboarding({ onDone, onRestore }) {
  const [courses, setCourses] = useState([]);
  const [others, setOthers] = useState([]);
  const [c, setC] = useState("");
  const [o, setO] = useState("");

  const add = (list, set, val, clear) => {
    const v = val.trim();
    if (v && !list.some((x) => x.toLowerCase() === v.toLowerCase())) set([...list, v]);
    clear("");
  };
  const finish = () => {
    let subjects = [];
    courses.forEach((n) => subjects.push(newSubject(n, "study", subjects)));
    subjects.push({ ...DEFAULT_SUBJECTS[0], active: courses.length === 0 });
    others.forEach((n) => subjects.push(newSubject(n, "focus", subjects)));
    subjects.push({ ...DEFAULT_SUBJECTS[1] });
    onDone(subjects);
  };
  const chip = (text, onRemove) => (
    <span key={text} style={{ display: "inline-flex", alignItems: "center", gap: 6, border: `1.5px solid ${C.ink}`, background: C.card, padding: "5px 9px", fontSize: 13 }}>
      {text}
      <button aria-label={`remove ${text}`} onClick={onRemove} style={{ ...linkBtn, color: C.red, fontSize: 14 }}>
        ×
      </button>
    </span>
  );

  return (
    <div data-testid="onboarding" style={{ margin: "16px 20px 0", border: `2px solid ${C.ink}`, background: C.card, padding: "18px 18px 16px" }}>
      <div style={{ ...h2, fontSize: 22 }}>WELCOME TO YOUR LEDGER</div>
      <div style={{ fontSize: 13, marginTop: 6, lineHeight: 1.5 }}>
        Workledger measures the time you spend focused, mainly on studying. Tell it what you're studying, and it'll keep a total for each course.
      </div>

      <div style={{ ...label, color: C.stamp, marginTop: 16 }}>1 · Your courses</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>{courses.map((n) => chip(n, () => setCourses(courses.filter((x) => x !== n))))}</div>
      <div style={{ display: "flex", gap: 10, marginTop: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <input
          data-testid="onboard-course"
          aria-label="Course name"
          style={{ ...input, flex: "1 1 200px", width: "auto" }}
          value={c}
          placeholder="e.g. Statistics — press Enter to add"
          onChange={(e) => setC(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add(courses, setCourses, c, setC)}
        />
        <button style={{ ...btn(C.stamp, C.paper), padding: "8px 14px" }} disabled={!c.trim()} onClick={() => add(courses, setCourses, c, setC)}>
          Add course
        </button>
      </div>

      <div style={{ ...label, marginTop: 18 }}>2 · Anything else you focus on? · optional</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        {others.map((n) => chip(n, () => setOthers(others.filter((x) => x !== n))))}
        {FOCUS_IDEAS.filter((i) => !others.includes(i)).map((i) => (
          <button key={i} onClick={() => setOthers([...others, i])} style={{ border: `1.5px dashed ${C.rule}`, background: "transparent", color: C.inkSoft, cursor: "pointer", padding: "5px 9px", fontFamily: "inherit", fontSize: 12 }}>
            + {i}
          </button>
        ))}
      </div>
      <input
        aria-label="Other focus"
        style={{ ...input, marginTop: 8, maxWidth: 360 }}
        value={o}
        placeholder="or type your own, Enter to add"
        onChange={(e) => setO(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add(others, setOthers, o, setO)}
      />

      <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", marginTop: 18 }}>
        <button data-testid="onboard-done" style={{ ...btn(C.ink, C.paper), fontFamily: DISP }} onClick={finish}>
          {courses.length ? `Start tracking ${courses.length} course${courses.length === 1 ? "" : "s"} →` : "Start tracking →"}
        </button>
        <span style={note}>You can change all of this later in settings.</span>
      </div>
      <div style={{ ...note, marginTop: 12 }}>
        Already use Workledger on another device?{" "}
        <button style={linkBtn} onClick={onRestore}>
          sign in instead
        </button>
      </div>
    </div>
  );
}

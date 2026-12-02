import React from "react";
import { C, DISP, btn, label } from "../theme";
import { dayKey } from "../lib/dates";
import { promptWeekKey, reviewStreak, shouldPromptDaily, shouldPromptWeekly } from "../lib/reviews";

/*
  Banner for the Today page: nudges a daily review in the evening and the
  weekly "wrapped" from Friday 17:00 to Sunday. Renders nothing otherwise.
*/
export default function ReviewPrompt({ entries = [], subjects, settings = {}, go, now }) {
  const at = now ? new Date(now) : new Date();
  const daily = shouldPromptDaily(settings, entries, at);
  const weekly = shouldPromptWeekly(settings, at);
  if (!daily && !weekly) return null;
  const today = dayKey(at);
  const streak = reviewStreak(settings, today);

  const row = (kicker, text, cta, to, testId, color) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 200px", minWidth: 0 }}>
        <div style={{ ...label, color }}>{kicker}</div>
        <div style={{ fontFamily: DISP, fontSize: 17, fontWeight: 600, letterSpacing: "0.03em", marginTop: 2 }}>{text}</div>
      </div>
      <button type="button" data-testid={testId} onClick={() => go(to)} style={{ ...btn(color, C.paper), padding: "9px 16px" }}>
        {cta}
      </button>
    </div>
  );

  return (
    <div
      data-testid="review-prompt"
      style={{ margin: "16px 20px 0", border: `1.5px solid ${C.ink}`, borderLeft: `8px solid ${C.stamp}`, background: C.card, padding: "12px 14px", display: "grid", gap: 12 }}
    >
      {daily &&
        row(
          streak > 1 ? `🔥 ${streak}-day review streak — keep it alive` : "End of day",
          "Wrap up today — 4 taps, 30 seconds",
          "Review →",
          `/review/day/${today}`,
          "review-prompt-day",
          C.stamp
        )}
      {weekly && row("Week's nearly done", "Your week is wrapped and ready", "Open →", `/review/week/${promptWeekKey(at)}`, "review-prompt-week", C.gold)}
    </div>
  );
}

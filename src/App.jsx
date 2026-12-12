import React, { useEffect, useMemo, useRef, useState } from "react";
import { fetchRemote, getSyncStatus, hasPendingSync, lastSavedAt, loadState, onSyncStatus, planIsNewer, saveState } from "./storage";
import { C, DISP, MONO, h2, input, isDark, label, linkBtn, nightColor, note } from "./theme";
import { applyTheme, readTheme } from "./lib/themePref";
import { clockFmt, dayKey, fmtMin, hhmmOf, isValidKey, shiftKey, todayKey, uid, weekStartKey } from "./lib/dates";
import { isVerified, records } from "./lib/insights";
import { buildBank, download, statementMarkdown } from "./lib/statement";
import { PLOT_PRICE_MIN } from "./lib/world";
import { makeBackup, mergeBackup } from "./lib/backup";
import { STARTER_SUBJECTS, subjectIndex, subjectTotals, subjectsFrom, withSubjects } from "./lib/subjects";
import SubjectSettings from "./components/SubjectSettings";
import AccountPanel from "./components/AccountPanel";
import { getAccount } from "./storage";
import DraftForm, { MOODS } from "./components/DraftForm";
import Toast from "./components/Toast";
import { askToNotify, buzz, chime, keepAwake, notify, primeAudio } from "./lib/alerts";
import BackupPanel from "./components/BackupPanel";
import { entriesCsv } from "./lib/csv";
import TodayPage from "./pages/TodayPage";
import InsightsPage from "./pages/InsightsPage";
import LedgerPage from "./pages/LedgerPage";
import WorldPage from "./pages/WorldPage";
import ReviewPage from "./pages/ReviewPage";
import SubjectPage from "./pages/SubjectPage";
import { crossed } from "./lib/milestones";
import { planFrom } from "./lib/plan";
import { weekPace } from "./lib/pace";

const CURRENCIES = { EUR: "€", USD: "$", GBP: "£", BRL: "R$" };
export const DEFAULT_SETTINGS = { name: "", rate: 25, currency: "EUR", dailyGoal: 4, weeklyGoal: 20 };

const PAGES = [
  { id: "today", label: "Today" },
  { id: "review", label: "Review" },
  { id: "insights", label: "Insights" },
  { id: "ledger", label: "Ledger" },
  { id: "world", label: "World" },
];

// pages reachable by link but not shown in the nav
const HIDDEN_PAGES = ["subject"];

/* A sign-in link that failed (expired, already used) comes back as #error=…&error_description=… */
function readAuthError() {
  const h = window.location.hash || "";
  if (!/error_description=|error_code=/.test(h)) return "";
  const q = new URLSearchParams(h.replace(/^#\/?/, ""));
  const code = q.get("error_code") || "";
  const desc = (q.get("error_description") || "").replace(/\+/g, " ");
  try {
    window.history.replaceState(null, "", window.location.pathname + "#/today");
  } catch {}
  return /expired|invalid/i.test(code + desc)
    ? "That sign-in link has expired or was already used. Send yourself a fresh one; it only works once, for about an hour."
    : desc || "Signing in didn't work. Try sending a new link.";
}
const AUTH_ERROR = readAuthError();

function parseHash() {
  const parts = (window.location.hash || "").replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const page = PAGES.some((p) => p.id === parts[0]) || HIDDEN_PAGES.includes(parts[0]) ? parts[0] : "today";
  return { page, a: parts[1] || null, b: parts[2] || null };
}

// Entries saved while the date field was blank lost their day; recover it from the start time when possible.
// Entries from before subjects existed get one inferred from their topic.
function repairEntries(list) {
  if (!Array.isArray(list)) return [];
  return withSubjects(
    list
      .filter((e) => e && typeof e === "object")
      .map((e) => (!isValidKey(e.date) && Number.isFinite(e.startedAt) ? { ...e, date: dayKey(e.startedAt) } : e))
  );
}

export default function WorkLedger() {
  const [ready, setReady] = useState(false);
  const [entries, setEntries] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [running, setRunning] = useState(null);
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState(null);
  const [projectField, setProjectField] = useState("");
  const [subjectField, setSubjectField] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [world, setWorld] = useState([]);
  const [route, setRoute] = useState(parseHash);
  const [authError, setAuthError] = useState(AUTH_ERROR);
  const [sync, setSync] = useState(getSyncStatus);
  useEffect(() => onSyncStatus(setSync), []);
  const [breakUntil, setBreakUntilRaw] = useState(() => {
    try {
      const v = Number(localStorage.getItem("wl:break")) || null;
      return v && v > Date.now() ? v : null;
    } catch {
      return null;
    }
  });
  const setBreakUntil = (v) => {
    if (v) {
      primeAudio();
      askToNotify();
    }
    setBreakUntilRaw(v);
    try {
      v ? localStorage.setItem("wl:break", String(v)) : localStorage.removeItem("wl:break");
    } catch {}
  };
  const [account, setAccount] = useState(null);
  const [toast, setToast] = useState(null);
  const [theme, setTheme] = useState(readTheme);
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    applyTheme(theme);
    setDark(isDark());
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const on = () => setDark(isDark());
    mq?.addEventListener?.("change", on);
    return () => mq?.removeEventListener?.("change", on);
  }, [theme]);
  const cycleTheme = () => setTheme((t) => (t === "auto" ? (isDark() ? "light" : "dark") : t === "dark" ? "light" : "auto"));
  const first = useRef(true);
  const migrated = useRef(false);

  useEffect(() => {
    (async () => {
      const s = await loadState();
      if (s) {
        const fixed = repairEntries(s.entries);
        migrated.current = !!s.needsSave || (Array.isArray(s.entries) && s.entries.some((e) => e && !e.subject));
        setEntries(fixed);
        setSubjectField(s.running?.subject || s.lastSubject || "");
        const st = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
        // ledgers from before subjects were configurable keep the list they were sorted into
        if (!Array.isArray(st.subjects) && fixed.length) {
          st.subjects = STARTER_SUBJECTS;
          migrated.current = true;
        }
        setSettings(st);
        setRunning(s.running || null);
        setProjectField(s.running?.project || s.lastProject || "");
        setWorld(Array.isArray(s.world) ? s.world : []);
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (first.current) {
      first.current = false;
      // the first render only echoes what was loaded, unless loading added subjects to old entries
      if (!migrated.current) return;
    }
    saveState({ entries, settings, running, lastProject: projectField, lastSubject: subjectField, world });
  }, [entries, settings, running, ready, projectField, subjectField, world]);

  // restores and imports can bring in entries without a subject
  useEffect(() => {
    if (ready && entries.some((e) => !e.subject)) setEntries((list) => withSubjects(list));
  }, [entries, ready]);
  // a brand-new ledger that got blocks by restoring skips onboarding: give it the subjects those blocks use
  useEffect(() => {
    if (!ready || !entries.length || Array.isArray(settings.subjects)) return;
    const used = new Set(entries.map((e) => e.subject));
    setSettings((st) => (Array.isArray(st.subjects) ? st : { ...st, subjects: STARTER_SUBJECTS.filter((x) => used.has(x.id)) }));
  }, [entries, ready, settings.subjects]);

  useEffect(() => {
    const i = setInterval(() => setTick((t) => t + 1), running || breakUntil ? 1000 : 30000);
    return () => clearInterval(i);
  }, [running, breakUntil]);

  const refreshAccount = () => getAccount().then(setAccount, () => setAccount(null));
  useEffect(() => {
    if (ready) refreshAccount();
  }, [ready]);
  const openAccount = () => {
    setShowSettings(true);
    setTimeout(() => document.getElementById("account")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };

  // pick up changes made elsewhere (another device, or Claude editing the plan) when the tab comes back
  useEffect(() => {
    if (!ready) return;
    let busy = false;
    const pull = async () => {
      if (busy || document.visibilityState !== "visible" || hasPendingSync()) return;
      busy = true;
      try {
        const r = await fetchRemote();
        if (!r || hasPendingSync()) return;
        if ((r.savedAt || 0) > lastSavedAt()) {
          setEntries(repairEntries(r.entries));
          setSettings((st) => ({ ...DEFAULT_SETTINGS, ...(r.settings || {}) }));
          setWorld(Array.isArray(r.world) ? r.world : []);
          setRunning((cur) => r.running ?? cur);
        } else if (r.settings?.plan) {
          setSettings((st) => (planIsNewer(r.settings.plan, st.plan) ? { ...st, plan: r.settings.plan } : st));
        }
      } finally {
        busy = false;
      }
    };
    const onVis = () => pull();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    const i = setInterval(pull, 120000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
      clearInterval(i);
    };
  }, [ready]);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.page]);

  const go = (path) => {
    window.location.hash = path;
  };

  const sym = CURRENCIES[settings.currency] || "€";
  const rate = Number(settings.rate) || 0;
  const money = (m) => `${sym}${((m / 60) * rate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  /* ---------- timer ---------- */
  const effMs = (r, at = Date.now()) => {
    if (!r) return 0;
    const paused = r.pausedMs + (r.pausedAt ? at - r.pausedAt : 0);
    return at - r.startedAt - paused;
  };
  const elapsedSec = running ? Math.max(0, Math.floor(effMs(running) / 1000)) : 0;
  const focusDone = running?.mode === "focus" && elapsedSec >= running.targetMin * 60;
  const focusLeft = running?.mode === "focus" ? Math.max(0, running.targetMin * 60 - elapsedSec) : 0;

  const rawSubjects = useMemo(() => subjectsFrom(settings), [settings]);
  // at night subject colours are lifted for contrast; the saved colours never change
  const subjects = useMemo(() => (dark ? rawSubjects.map((x) => ({ ...x, color: nightColor(x.color) })) : rawSubjects), [rawSubjects, dark]);
  const subjIdx = useMemo(() => subjectIndex(subjects), [subjects]);
  const subjectName = (id) => subjIdx[id]?.name || "";

  useEffect(() => {
    document.title = running
      ? `${running.pausedAt ? "❚❚" : "●"} ${clockFmt(elapsedSec)} · ${subjectName(running.subject) || running.project}`
      : "Work Ledger";
  }, [running, elapsedSec, subjIdx]);

  /* ---------- lifetime numbers ---------- */
  const stats = useMemo(() => {
    let vMin = 0,
      uMin = 0,
      payMin = 0,
      last28PayMin = 0;
    const cutoff = shiftKey(todayKey(), -28);
    entries.forEach((e) => {
      const mult = e.mult || 1;
      if (isVerified(e)) {
        vMin += e.minutes;
        payMin += e.minutes * mult;
        if (e.date >= cutoff) last28PayMin += e.minutes * mult;
      } else uMin += e.minutes;
    });
    const weeklyRun = last28PayMin / 4;
    return { vMin, uMin, payMin, weeklyRun, annualMin: weeklyRun * 52 };
  }, [entries]);
  const today = todayKey();
  const recs = useMemo(() => records(entries), [entries, today]);
  const walletMin = stats.payMin - world.length * PLOT_PRICE_MIN;

  const frames = useMemo(() => {
    const ws = weekStartKey(today); // week runs Monday to Sunday
    const ms = today.slice(0, 8) + "01";
    return [
      { id: "day", title: "Today", t: subjectTotals(entries, subjects, today, today) },
      { id: "week", title: "This week", t: subjectTotals(entries, subjects, ws, shiftKey(ws, 6)) },
      { id: "month", title: "This month", t: subjectTotals(entries, subjects, ms, today.slice(0, 8) + "31") },
      { id: "all", title: "All time", t: subjectTotals(entries, subjects) },
    ];
  }, [entries, subjects, today]);
  const thisWeek = frames[1].t;
  const weekStudyTarget = useMemo(() => weekPace([], subjects, planFrom(settings, subjects), today).target, [settings, subjects, today]);

  /* ---------- sprint end: chime, buzz, notify; keep the screen on while a sprint runs ---------- */
  const sprintKey = running?.mode === "focus" ? running.startedAt : null;
  useEffect(() => {
    if (!sprintKey || !running) return;
    const leftMs = running.targetMin * 60000 - effMs(running);
    const fire = () => {
      chime();
      buzz();
      notify("Sprint done ✓", `${running.targetMin} min of ${subjectName(running.subject) || running.project}. Tap to finish it.`);
    };
    if (leftMs <= 0) return;
    const t = setTimeout(fire, leftMs);
    return () => clearTimeout(t);
  }, [sprintKey]);
  // break over: chime, buzz, notify
  useEffect(() => {
    if (!breakUntil) return;
    const left = breakUntil - Date.now();
    const t = setTimeout(() => {
      chime();
      buzz();
      notify("Break's over ☕", "Pick a subject and start the next block.");
      setBreakUntil(null);
    }, Math.max(0, left));
    return () => clearTimeout(t);
  }, [breakUntil]);
  useEffect(() => {
    if (running && breakUntil) setBreakUntil(null);
  }, [!!running]);
  useEffect(() => {
    keepAwake(!!sprintKey);
    const onVis = () => document.visibilityState === "visible" && keepAwake(!!sprintKey);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [sprintKey]);

  // recent topics per subject, newest first, for the topic suggestions
  const topics = useMemo(() => {
    const out = {};
    [...entries]
      .sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt || 0) - (a.startedAt || 0))
      .forEach((e) => {
        const t = e.project?.trim();
        if (!t || t === subjectName(e.subject)) return;
        const list = (out[e.subject] = out[e.subject] || []);
        if (list.length < 12 && !list.includes(t)) list.push(t);
      });
    return out;
  }, [entries, subjIdx]);

  /* ---------- actions ---------- */
  const inCooldown = Date.now() < cooldownUntil;
  const start = (mode, targetMin = 0) => {
    if (!subjIdx[subjectField] || Date.now() < cooldownUntil || running) return;
    primeAudio();
    if (mode === "focus") askToNotify();
    setRunning({
      startedAt: Date.now(),
      subject: subjectField,
      project: projectField.trim() || subjectName(subjectField),
      mode,
      targetMin,
      pausedMs: 0,
      pausedAt: null,
      pauseCount: 0,
    });
  };
  const retag = (patch) => {
    setRunning((r) => {
      if (!r) return r;
      // a topic that was just the old subject's name follows the switch
      const extra = patch.subject && patch.project == null && r.project === subjectName(r.subject) ? { project: subjectName(patch.subject) } : {};
      return { ...r, ...extra, ...patch };
    });
    if (patch.subject) setSubjectField(patch.subject);
    if (patch.project != null) setProjectField(patch.project);
  };
  const backdate = (min) => setRunning((r) => (r && r.mode === "normal" ? { ...r, startedAt: r.startedAt - min * 60000 } : r));
  const pause = () => setRunning((r) => (r && !r.pausedAt ? { ...r, pausedAt: Date.now(), pauseCount: r.pauseCount + 1 } : r));
  const resume = () => setRunning((r) => (r && r.pausedAt ? { ...r, pausedMs: r.pausedMs + (Date.now() - r.pausedAt), pausedAt: null } : r));
  const stop = () => {
    if (!running) return;
    const mins = Math.max(1, Math.round(effMs(running) / 60000));
    let mult = 1;
    if (running.mode === "focus") mult = mins >= running.targetMin ? 1.5 : 0.5;
    setDraft({
      id: uid(),
      date: dayKey(running.startedAt),
      minutes: mins,
      subject: running.subject || subjectField,
      project: running.project,
      output: "",
      evidence: "",
      mult,
      mode: running.mode,
      pauseCount: running.pauseCount,
      targetMin: running.targetMin,
      startedAt: running.startedAt,
      endedAt: Date.now(),
      started: hhmmOf(running.startedAt),
      suspect: mins < 5,
    });
    setRunning(null);
    setCooldownUntil(Date.now() + 3000);
  };
  const manual = (date = todayKey()) => {
    setDraft({
      id: uid(),
      date,
      minutes: "60",
      subject: subjIdx[subjectField] ? subjectField : "",
      project: projectField || "",
      output: "",
      evidence: "",
      mult: 1,
      mode: "normal",
      pauseCount: 0,
      started: "",
      manual: true,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const commit = (extra = {}) => {
    const minutes = Math.max(1, Math.round(Number(draft.minutes)) || 1);
    const e = {
      ...draft,
      ...extra,
      verified: true,
      minutes,
      project: draft.project.trim() || subjectName(draft.subject),
      output: draft.output.trim(),
      evidence: draft.evidence.trim(),
      suspect: false,
    };
    if (e.mood == null) delete e.mood;
    if (draft.manual) {
      if (/^\d{2}:\d{2}$/.test(draft.started)) e.startedAt = new Date(`${draft.date}T${draft.started}:00`).getTime();
      else e.started = "—";
    }
    setEntries((list) => [...list, e]);
    setSubjectField(e.subject);
    if (draft.manual) setProjectField(draft.project.trim());
    const before = draft;
    setDraft(null);
    const face = MOODS.find((m) => m.v === e.mood)?.face || "✓";
    const prevMin = entries.filter((x) => x.subject === e.subject).reduce((a, x) => a + (Number(x.minutes) || 0), 0);
    const stampHit = crossed(prevMin, prevMin + e.minutes);
    setToast({
      id: e.id,
      text: stampHit ? `★ ${stampHit} of ${subjectName(e.subject)} reached! ${face}` : `Saved ${fmtMin(e.minutes)} of ${subjectName(e.subject) || e.project} ${face}`,
      undo: () => {
        setEntries((list) => list.filter((x) => x.id !== e.id));
        setDraft(before);
      },
    });
  };
  const updateEntry = (id, patch) => setEntries((list) => list.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const deleteEntry = (id) => setEntries((list) => list.filter((x) => x.id !== id));
  const downloadBackup = () => {
    download(`workledger-backup-${new Date().toISOString().slice(0, 10)}.json`, makeBackup({ entries, settings, world }), "application/json");
    setSettings((s) => ({ ...s, lastBackupAt: Date.now() }));
  };
  const restoreBackup = (incoming) => {
    const r = mergeBackup({ entries, settings, world }, incoming, DEFAULT_SETTINGS);
    setEntries(r.entries);
    setWorld(r.world);
    setSettings(r.settings);
    return r;
  };
  const exportStatement = () =>
    download(`work-statement-${new Date().toISOString().slice(0, 10)}.md`, statementMarkdown({ bank: buildBank(entries), settings, stats, sym }));

  if (!ready) return <div style={{ background: C.paper, color: C.inkSoft, fontFamily: MONO, padding: 40 }}>Opening the ledger…</div>;

  const updateSettings = (fn) => setSettings((st) => fn(st));
  const setSubjects = (list) => {
    const raw = Object.fromEntries(rawSubjects.map((x) => [x.id, x.color]));
    setSettings((st) => ({ ...st, subjects: list.map((x) => (raw[x.id] ? { ...x, color: raw[x.id] } : x)) }));
  };
  const pageProps = { entries, settings, subjects, updateSettings, money, go, route, recs, onSave: updateEntry, onDelete: deleteEntry };

  return (
    <div style={{ background: C.paper, color: C.ink, fontFamily: MONO, minHeight: "100%", padding: "0 0 48px" }}>
      {/* header */}
      <div style={{ padding: "22px 20px 14px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16 }}>
          <div>
            <div style={{ fontFamily: DISP, fontSize: 34, fontWeight: 600, letterSpacing: "0.06em", lineHeight: 1 }}>WORK LEDGER</div>
            <div style={{ ...label, marginTop: 6 }}>
              {settings.name ? `${settings.name} · ` : ""}study &amp; focus time
              <button onClick={() => setShowSettings((s) => !s)} style={{ ...linkBtn, marginLeft: 10 }}>
                {showSettings ? "close settings" : "settings"}
              </button>
              <button
                data-testid="theme-toggle"
                onClick={cycleTheme}
                title={`Theme: ${theme === "auto" ? "follows your device" : theme}. Tap to change.`}
                aria-label={`Theme: ${theme}`}
                style={{ ...linkBtn, marginLeft: 10 }}
              >
                {theme === "auto" ? "auto theme" : theme === "dark" ? "☾ night" : "☀ day"}
              </button>
              {account?.configured && (sync === "offline" || sync === "error") ? (
                <span data-testid="sync-status" title="Everything is saved on this device and will upload when the connection is back." style={{ marginLeft: 10, color: C.gold }}>
                  {sync === "offline" ? "⚠ offline · saved here" : "⚠ not synced yet · retrying"}
                </span>
              ) : (
                account?.configured &&
                (account.isAnonymous ? (
                  <button data-testid="header-signin" onClick={openAccount} style={{ ...linkBtn, marginLeft: 10, color: C.gold }}>
                    sync devices
                  </button>
                ) : (
                  <span data-testid="sync-status" title={`Signed in as ${account.email}`} style={{ marginLeft: 10, color: C.forest }}>
                    {sync === "saving" ? "☁ saving…" : "☁ synced"}
                  </span>
                ))
              )}
            </div>
          </div>
          <div data-testid="lifetime" style={{ display: "flex", gap: 22, textAlign: "right", flexWrap: "wrap" }}>
            <div>
              <div style={label}>Study this week</div>
              <div className="lifetime-num" style={{ fontFamily: DISP, fontSize: 40, fontWeight: 600, color: C.stamp, lineHeight: 1 }}>{fmtMin(thisWeek.study)}</div>
              {weekStudyTarget > 0 && (
                <div data-testid="header-study-target" style={{ ...note, marginTop: 3, color: thisWeek.study >= weekStudyTarget ? C.forest : C.inkSoft }}>
                  of {fmtMin(weekStudyTarget).replace(" 00m", "h")} · {thisWeek.study >= weekStudyTarget ? "hit ✓" : `${fmtMin(weekStudyTarget - thisWeek.study)} left`}
                </div>
              )}
            </div>
            <div>
              <div style={label}>Focus this week</div>
              <div className="lifetime-num" style={{ fontFamily: DISP, fontSize: 40, fontWeight: 600, lineHeight: 1 }}>{fmtMin(thisWeek.focus)}</div>
            </div>
            <div style={{ alignSelf: "flex-end" }}>
              <div style={label}>Wallet</div>
              <div style={{ fontFamily: DISP, fontSize: 20, fontWeight: 600, color: C.red, lineHeight: 1.2 }}>{money(walletMin)}</div>
            </div>
          </div>
        </div>

        {showSettings && (
          <div style={{ marginTop: 16, border: `1.5px solid ${C.ink}`, background: C.card, padding: "14px 16px" }}>
            <AccountPanel account={account} onChanged={refreshAccount} />
            <div style={{ height: account?.configured ? 20 : 0 }} />
            <SubjectSettings subjects={rawSubjects} entries={entries} onChange={(list) => setSettings((st) => ({ ...st, subjects: list }))} />
            <div style={{ ...label, color: C.ink, marginTop: 20 }}>Goals &amp; wallet</div>
            <div style={{ display: "flex", gap: 16, marginTop: 8, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 160px" }}>
                <div style={label}>Your name</div>
                <input style={input} value={settings.name} placeholder="your name" onChange={(e) => setSettings({ ...settings, name: e.target.value })} />
              </div>
              <div style={{ width: 120 }}>
                <div style={label}>Daily goal · h</div>
                <input
                  style={input}
                  type="number"
                  min="0"
                  step="0.5"
                  value={settings.dailyGoal}
                  onChange={(e) => setSettings({ ...settings, dailyGoal: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
              <div style={{ width: 120 }}>
                <div style={label}>Weekly goal · h</div>
                <input
                  style={input}
                  type="number"
                  min="0"
                  step="1"
                  value={settings.weeklyGoal}
                  onChange={(e) => setSettings({ ...settings, weeklyGoal: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
              <div style={{ width: 110 }}>
                <div style={label}>Wallet rate / hr</div>
                <input style={input} type="number" value={settings.rate} onChange={(e) => setSettings({ ...settings, rate: Number(e.target.value) || 0 })} />
              </div>
              <div style={{ width: 110 }}>
                <div style={label}>Currency</div>
                <select style={input} value={settings.currency} onChange={(e) => setSettings({ ...settings, currency: e.target.value })}>
                  {Object.keys(CURRENCIES).map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ ...note, marginTop: 8 }}>
              The wallet is play money for the World page: each verified hour earns the rate above. Goals count all focus time.
            </div>
          </div>
        )}

        {/* time frames at a glance */}
        <div data-testid="frames" className="frames" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 0, marginTop: 16, border: `1.5px solid ${C.ink}` }}>
          {frames.map((f, i) => (
            <button
              key={f.id}
              className={`f-${f.id}`}
              onClick={() => go(`/insights/${f.id}/${today}`)}
              style={{
                background: "none",
                border: "none",
                borderLeft: i ? `1px solid ${C.rule}` : "none",
                padding: "8px 12px",
                textAlign: "left",
                cursor: "pointer",
                fontFamily: "inherit",
                color: "inherit",
              }}
            >
              <div style={label}>
                {f.title}
                {i === 0 && recs.streak > 1 && (
                  <span data-testid="streak-chip" title={`Focused ${recs.streak} days in a row · best ${recs.longestStreak}`} style={{ color: C.red, marginLeft: 6 }}>
                    🔥 {recs.streak} days
                  </span>
                )}
              </div>
              <div style={{ fontFamily: DISP, fontSize: 20, fontWeight: 600, color: C.stamp }}>{fmtMin(f.t.study)} study</div>
              <div style={{ fontSize: 11, color: C.inkSoft }}>{fmtMin(f.t.focus)} focus in total</div>
            </button>
          ))}
        </div>
      </div>

      {/* navigation */}
      <nav
        style={{
          position: "sticky",
          top: 0,
          zIndex: 5,
          background: C.paper,
          borderTop: `2px solid ${C.ink}`,
          borderBottom: `2px solid ${C.ink}`,
          display: "flex",
          alignItems: "stretch",
          flexWrap: "wrap",
          padding: "0 12px",
        }}
      >
        {PAGES.map((p) => {
          const active = route.page === p.id;
          return (
            <a
              key={p.id}
              href={`#/${p.id}`}
              aria-current={active ? "page" : undefined}
              style={{
                ...h2,
                fontSize: 14,
                padding: "12px 10px 10px",
                color: active ? C.ink : C.inkSoft,
                textDecoration: "none",
                borderBottom: `3px solid ${active ? C.red : "transparent"}`,
              }}
            >
              {p.label.toUpperCase()}
            </a>
          );
        })}
        {running && (
          <a
            href="#/today"
            data-testid="running-pill"
            style={{
              marginLeft: "auto",
              alignSelf: "center",
              fontSize: 12,
              color: running.pausedAt ? C.inkSoft : running.mode === "focus" ? C.gold : C.red,
              textDecoration: "none",
              border: `1px solid currentColor`,
              padding: "3px 8px",
              whiteSpace: "nowrap",
            }}
          >
            {running.pausedAt ? "❚❚ paused" : "● focusing"} · {Math.floor(elapsedSec / 60)} min · {subjectName(running.subject) || running.project}
          </a>
        )}
      </nav>

      {authError && (
        <div data-testid="auth-error" role="alert" style={{ padding: "12px 20px", background: C.paperDeep, borderBottom: `2px solid ${C.red}`, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
          <span style={{ flex: "1 1 240px" }}>{authError}</span>
          <button
            style={{ ...linkBtn, color: C.red }}
            onClick={() => {
              setAuthError("");
              openAccount();
            }}
          >
            send a new link
          </button>
          <button aria-label="dismiss" style={{ ...linkBtn, color: C.inkSoft }} onClick={() => setAuthError("")}>
            ×
          </button>
        </div>
      )}

      {draft && <DraftForm key={draft.id} draft={draft} setDraft={setDraft} onCommit={commit} money={money} subjects={subjects} />}

      {route.page === "today" && (
        <TodayPage
          {...pageProps}
          stats={{ ...stats, streak: recs.streak }}
          running={running}
          elapsedSec={elapsedSec}
          focusDone={focusDone}
          focusLeft={focusLeft}
          projectField={projectField}
          setProjectField={setProjectField}
          subjectField={subjectField}
          setSubjectField={setSubjectField}
          onSubjectsChange={setSubjects}
          backdate={backdate}
          retag={retag}
          onOnboarded={(list, name) => {
            setSettings((st) => ({ ...st, subjects: list, ...(name ? { name } : {}) }));
            const first = list.find((x) => x.active);
            if (first) setSubjectField(first.id);
          }}
          openAccount={openAccount}
          topics={topics}
          start={start}
          pause={pause}
          resume={resume}
          stop={stop}
          manual={manual}
          inCooldown={inCooldown}
          tick={tick}
          onBackup={downloadBackup}
          breakUntil={breakUntil}
          setBreakUntil={setBreakUntil}
        />
      )}
      {route.page === "review" && <ReviewPage {...pageProps} />}
      {route.page === "subject" && <SubjectPage {...pageProps} />}
      {route.page === "insights" && <InsightsPage {...pageProps} />}
      {route.page === "ledger" && (
        <LedgerPage
          {...pageProps}
          onLogOn={manual}
          onExport={exportStatement}
          backup={<BackupPanel entries={entries} settings={settings} onRestore={restoreBackup} onDownload={downloadBackup} onCsv={() => download(`workledger-${new Date().toISOString().slice(0, 10)}.csv`, entriesCsv(entries, rawSubjects), "text/csv")} />}
        />
      )}
      {route.page === "world" && <WorldPage world={world} setWorld={setWorld} walletMin={walletMin} money={money} />}

      <Toast toast={toast} onClose={() => setToast(null)} />

      <footer data-testid="version" style={{ padding: "36px 20px 0", fontSize: 10, color: C.inkSoft, textAlign: "center" }}>
        Work Ledger · version {__BUILD_COMMIT__} · built{" "}
        {new Date(__BUILD_TIME__).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
      </footer>
    </div>
  );
}

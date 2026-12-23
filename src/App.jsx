import React, { useEffect, useMemo, useRef, useState } from "react";
import { fetchRemote, getSyncStatus, hasPendingSync, lastSavedAt, loadState, onSyncStatus, planIsNewer, saveState } from "./storage";
import { C, FONT, ghostBtn, input, isDark, label, linkBtn, nightColor, note } from "./theme";
import { applyTheme, readTheme } from "./lib/themePref";
import { clockFmt, dayKey, dur, hhmmOf, isValidKey, shiftKey, todayKey, uid, weekStartKey } from "./lib/dates";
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
import { planFrom, withPlan } from "./lib/plan";
import { sinceStart, studyEntries, yearStartKey } from "./lib/pace";
import GoalEditor from "./components/GoalEditor";

const CURRENCIES = { EUR: "€", USD: "$", GBP: "£", BRL: "R$" };
export const DEFAULT_SETTINGS = { name: "", rate: 25, currency: "EUR" };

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
      : "Workledger";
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
  // Pages only see blocks since the start date. The full history stays in `entries` for saving, backups and the wallet.
  const plan = useMemo(() => planFrom(settings, subjects), [settings, subjects]);
  const shown = useMemo(() => sinceStart(entries, plan.startDate), [entries, plan.startDate]);
  const recs = useMemo(() => records(studyEntries(shown, subjects)), [shown, subjects, today]);
  const walletMin = stats.payMin - world.length * PLOT_PRICE_MIN;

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
    [...shown]
      .sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt || 0) - (a.startedAt || 0))
      .forEach((e) => {
        const t = e.project?.trim();
        if (!t || t === subjectName(e.subject)) return;
        const list = (out[e.subject] = out[e.subject] || []);
        if (list.length < 12 && !list.includes(t)) list.push(t);
      });
    return out;
  }, [shown, subjIdx]);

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
    window.scrollTo({ top: 0 }); // the closing card opens at the top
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
    const yearStart = yearStartKey(today, plan);
    const prevMin = shown.filter((x) => x.subject === e.subject && x.date >= yearStart).reduce((a, x) => a + (Number(x.minutes) || 0), 0);
    const stampHit = crossed(prevMin, prevMin + e.minutes);
    setToast({
      id: e.id,
      text: stampHit ? `★ ${stampHit} of ${subjectName(e.subject)} reached! ${face}` : `Saved ${dur(e.minutes)} of ${subjectName(e.subject) || e.project} ${face}${plan.startDate && e.date < plan.startDate ? " (hidden, it's before your start date)" : ""}`,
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

  if (!ready) return <div style={{ background: C.paper, color: C.inkSoft, fontFamily: FONT, padding: 40 }}>Opening the ledger…</div>;

  const updateSettings = (fn) => setSettings((st) => fn(st));
  const setSubjects = (list) => {
    const raw = Object.fromEntries(rawSubjects.map((x) => [x.id, x.color]));
    setSettings((st) => ({ ...st, subjects: list.map((x) => (raw[x.id] ? { ...x, color: raw[x.id] } : x)) }));
  };
  const pageProps = { entries: shown, hiddenCount: entries.length - shown.length, settings, subjects, updateSettings, money, go, route, recs, onSave: updateEntry, onDelete: deleteEntry };

  return (
    <div style={{ background: C.paper, color: C.ink, fontFamily: FONT, minHeight: "100%", paddingBottom: 48 }}>
      <header className="top">
        <a href="#/today" className="wordmark">
          Workledger
        </a>
        <nav aria-label="Pages">
          {PAGES.map((p) => (
            <a key={p.id} href={`#/${p.id}`} aria-current={route.page === p.id ? "page" : undefined}>
              {p.label}
            </a>
          ))}
        </nav>
        <div className="top-end">
          {running && (
            <a href="#/today" data-testid="running-pill" className="pill" style={{ color: running.pausedAt ? C.inkSoft : subjIdx[running.subject]?.color || C.ink }}>
              {running.pausedAt ? "Paused" : "●"} {Math.floor(elapsedSec / 60)} min, {subjectName(running.subject) || running.project}
            </a>
          )}
          {account?.configured && (sync === "offline" || sync === "error") && (
            <span data-testid="sync-status" title="Everything is saved on this device and will upload when the connection is back." style={{ ...label, color: C.gold }}>
              {sync === "offline" ? "Offline, saved here" : "Not synced yet, retrying"}
            </span>
          )}
          <button onClick={() => setShowSettings((x) => !x)} aria-expanded={showSettings} style={linkBtn}>
            {showSettings ? "Close settings" : "Settings"}
          </button>
        </div>
      </header>

      <div className="page narrow" style={{ paddingTop: 0, paddingBottom: 0 }}>
        {showSettings && (
          <div style={{ marginBottom: 32, border: `1px solid ${C.ruleFaint}`, borderRadius: 14, background: C.card, padding: "14px 16px" }}>
            <AccountPanel account={account} onChanged={refreshAccount} />
            <div style={{ height: account?.configured ? 20 : 0 }} />
            <SubjectSettings subjects={rawSubjects} entries={entries} shown={shown} onChange={(list) => setSettings((st) => ({ ...st, subjects: list }))} />
            <div style={{ ...label, color: C.ink, fontWeight: 600, marginTop: 26 }}>Study goal</div>
            <GoalEditor plan={plan} today={today} hidden={entries.length - shown.length} change={(fn) => setSettings((st) => withPlan(st, fn, subjects))} />
            <div style={{ ...label, color: C.ink, fontWeight: 600, marginTop: 26 }}>You and your screen</div>
            <div style={{ display: "flex", gap: 16, marginTop: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: "1 1 160px" }}>
                <div style={label}>Your name</div>
                <input aria-label="Your name" style={input} value={settings.name} onChange={(e) => setSettings({ ...settings, name: e.target.value })} />
              </div>
              <button data-testid="theme-toggle" onClick={cycleTheme} aria-label={`Theme: ${theme}`} style={ghostBtn()}>
                Theme: {theme === "auto" ? "same as device" : theme === "dark" ? "night" : "day"}
              </button>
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
              The wallet is play money for the World page: each verified hour earns the rate above.
            </div>
          </div>
        )}

      </div>

      {authError && (
        <div data-testid="auth-error" role="alert" style={{ padding: "12px 20px", background: C.paperDeep, borderBottom: `2px solid ${C.red}`, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", fontSize: 14 }}>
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

      {draft && <DraftForm key={draft.id} draft={draft} setDraft={setDraft} onCommit={commit} subjects={subjects} />}

      {route.page === "today" && (
        <TodayPage
          {...pageProps}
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

      <footer data-testid="version" style={{ padding: "36px 20px 0", fontSize: 12, color: C.inkSoft, textAlign: "center" }}>
        Workledger, version {__BUILD_COMMIT__}, built{" "}
        {new Date(__BUILD_TIME__).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
      </footer>
    </div>
  );
}

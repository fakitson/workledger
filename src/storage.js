// Storage backend for the work ledger.
//
// State shape: { entries: [], settings: {}, running: {}|null, lastProject: "", lastSubject: "", world: [] }
// Each entry: { id, date, minutes, subject, project (free-text topic), output, evidence, mode, mult, ... }
//
// localStorage is the synchronous write-through cache — every save lands there
// immediately, so a refresh or closed tab never loses data. When Supabase is
// configured, the same state mirrors to the `ledger` table (one row per user,
// RLS-scoped) on a short debounce, flushed when the tab is hidden or closed.
// On load, whichever copy has the newest savedAt wins.
//
// Edits made from outside the app (e.g. Claude updating settings.plan with
// SQL) should bump settings._runtime.savedAt so open apps pick them up; a
// newer settings.plan.updatedAt is also kept on every save and pulled in by
// open apps even when savedAt was not bumped.
//
// The ledger table columns are (user_id, entries jsonb, settings jsonb,
// world int[]). Runtime state (running timer, lastProject, savedAt) travels
// inside the settings jsonb under "_runtime" and is split back out on load.

import { supabase } from "./supabaseClient";

const KEY = "worklog:v1";
const SYNC_DEBOUNCE_MS = 800;

function readLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocal(state) {
  try {
    // remember whose ledger this cache is, so signing in as someone else merges instead of overwriting
    localStorage.setItem(KEY, JSON.stringify(currentUserId ? { ...state, userId: currentUserId } : state));
  } catch (e) {
    console.error("local save failed", e);
  }
}

/* ---------- supabase auth: anonymous session, persisted per device ---------- */

let userIdPromise = null;
let currentUserId = null;

function ensureUserId() {
  if (!supabase) return Promise.resolve(null);
  if (!userIdPromise) {
    userIdPromise = (async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session?.user) return (currentUserId = sessionData.session.user.id);
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) {
        console.error("anonymous sign-in failed (enable it in Supabase auth settings)", error);
        return null;
      }
      return (currentUserId = data.user?.id ?? null);
    })().catch((e) => {
      console.error("supabase auth failed", e);
      return null;
    });
  }
  return userIdPromise;
}

/* ---------- row <-> state mapping ---------- */

function rowToState(row) {
  const settings = row.settings || {};
  const { _runtime, ...userSettings } = settings;
  return {
    entries: row.entries || [],
    settings: userSettings,
    running: _runtime?.running ?? null,
    lastProject: _runtime?.lastProject ?? "",
    lastSubject: _runtime?.lastSubject ?? "",
    world: row.world || [],
    savedAt: _runtime?.savedAt ?? 0,
  };
}

function stateToRow(state, userId) {
  return {
    user_id: userId,
    entries: state.entries || [],
    settings: {
      ...(state.settings || {}),
      _runtime: {
        running: state.running ?? null,
        lastProject: state.lastProject ?? "",
        lastSubject: state.lastSubject ?? "",
        savedAt: state.savedAt ?? Date.now(),
      },
    },
    world: state.world || [],
  };
}

/* ---------- remote sync (debounced) ---------- */

let pendingState = null;
let syncTimer = null;
let lastSaved = 0;

const stamp = (x) => (x && typeof x.updatedAt === "string" ? Date.parse(x.updatedAt) || 0 : 0);
/** True when plan `a` was updated after plan `b`. */
export const planIsNewer = (a, b) => stamp(a) > stamp(b);

/* ---------- sync status: "ok" | "saving" | "offline" | "error" ---------- */
let syncStatus = "ok";
const syncListeners = new Set();
function setSyncStatus(st) {
  if (st === syncStatus) return;
  syncStatus = st;
  syncListeners.forEach((fn) => fn(st));
}
export const getSyncStatus = () => syncStatus;
export function onSyncStatus(fn) {
  syncListeners.add(fn);
  return () => syncListeners.delete(fn);
}
let retryTimer = null;
function scheduleRetry(state) {
  // keep the failed state unless something newer is already queued
  if (!pendingState) pendingState = state;
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    flushRemote();
  }, 30000);
}

async function pushRemote(state) {
  setSyncStatus("saving");
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (offline) {
    setSyncStatus("offline");
    return scheduleRetry(state);
  }
  let userId;
  try {
    userId = await ensureUserId();
  } catch {
    userId = null;
  }
  if (!userId) {
    userIdPromise = null; // try signing in again next time
    setSyncStatus("error");
    return scheduleRetry(state);
  }
  const row = stateToRow(state, userId);
  // never clobber a plan that was edited from outside after this tab last saw it
  try {
    const { data } = await supabase.from("ledger").select("settings").eq("user_id", userId).maybeSingle();
    const remotePlan = data?.settings?.plan;
    if (remotePlan && planIsNewer(remotePlan, row.settings.plan)) row.settings = { ...row.settings, plan: remotePlan };
  } catch {
    /* best effort */
  }
  let error;
  try {
    ({ error } = await supabase.from("ledger").upsert(row, { onConflict: "user_id" }));
  } catch (e) {
    error = e;
  }
  if (error) {
    console.error("supabase save failed", error);
    setSyncStatus(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error");
    return scheduleRetry(state);
  }
  if (!pendingState) setSyncStatus("ok");
}

function flushRemote() {
  if (!pendingState) return;
  const state = pendingState;
  pendingState = null;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  pushRemote(state);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushRemote();
  });
  window.addEventListener("pagehide", flushRemote);
  window.addEventListener("online", () => flushRemote());
  window.addEventListener("offline", () => pendingState && setSyncStatus("offline"));
}

/* ---------- public api ---------- */

export async function loadState() {
  const local = readLocal();
  lastSaved = local?.savedAt || 0;
  if (!supabase) return local;

  try {
    const userId = await ensureUserId();
    if (!userId) return local;
    const { data, error } = await supabase
      .from("ledger")
      .select("entries, settings, world")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return local;
    if (local?.userId && local.userId !== userId) {
      // this browser's cache belongs to another (usually anonymous) user: fold it into the account
      const remote = data ? rowToState(data) : { entries: [], settings: local.settings || {}, world: [], running: null, lastProject: "", savedAt: 0 };
      lastSaved = 0;
      return { ...mergeInto(remote, local), needsSave: true };
    }
    if (!data) return local;
    const remote = rowToState(data);
    if (!local) {
      lastSaved = remote.savedAt || 0;
      return remote;
    }
    if (!local.userId) {
      // a cache from before accounts: we can't tell whose it is, so keep the newer copy and add anything only the other has
      const newer = (remote.savedAt || 0) > (local.savedAt || 0) ? remote : local;
      const older = newer === remote ? local : remote;
      const merged = mergeInto(newer, older);
      lastSaved = newer.savedAt || 0;
      return merged.merged ? { ...merged, needsSave: true } : newer;
    }
    const pick = (remote.savedAt || 0) > (local.savedAt || 0) ? remote : local;
    lastSaved = pick.savedAt || 0;
    // a plan edited from outside wins even if the rest of the local copy is newer
    const rp = remote.settings?.plan;
    if (pick === local && rp && planIsNewer(rp, local.settings?.plan)) return { ...local, settings: { ...(local.settings || {}), plan: rp } };
    return pick;
  } catch (e) {
    console.error("supabase load failed", e);
    return local;
  }
}

const sig = (e) => [e.date, e.minutes, String(e.project || "").trim().toLowerCase(), String(e.output || "").trim().toLowerCase()].join("|");

/** `base` plus the entries and forest plots of `extra` it doesn't have yet. Never drops anything. */
export function mergeInto(base, extra) {
  const ids = new Set((base.entries || []).map((e) => e.id));
  const sigs = new Set((base.entries || []).map(sig));
  const added = (extra.entries || []).filter((e) => e && !ids.has(e.id) && !sigs.has(sig(e)));
  return {
    ...base,
    entries: [...(base.entries || []), ...added],
    world: [...new Set([...(base.world || []), ...(extra.world || [])])],
    running: base.running || extra.running || null,
    merged: added.length,
  };
}

/* ---------- accounts ---------- */

const redirectTo = () => (typeof window === "undefined" ? undefined : window.location.origin + window.location.pathname);

/** { configured, userId, email, isAnonymous } for the account in this browser. */
export async function getAccount() {
  if (!supabase) return { configured: false };
  await ensureUserId();
  const { data } = await supabase.auth.getUser();
  const u = data?.user;
  return { configured: true, userId: u?.id || null, email: u?.email || null, pendingEmail: u?.new_email || null, isAnonymous: !u || !!u.is_anonymous };
}

/** Attach an email to this browser's (anonymous) ledger. Same user id, so nothing moves. */
export async function saveToAccount(email) {
  await ensureUserId();
  const { error } = await supabase.auth.updateUser({ email: email.trim() }, { emailRedirectTo: redirectTo() });
  if (error) throw error;
}

/** Email a sign-in link. On return this browser's own blocks are merged into that account. */
export async function sendSignInLink(email) {
  flushRemote();
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo(), shouldCreateUser: true } });
  if (error) throw error;
}

/** Sign out and forget this browser's copy; signing back in brings everything back. */
export async function signOut() {
  flushRemote();
  await supabase.auth.signOut();
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  userIdPromise = null;
  currentUserId = null;
}

/** The remote copy, or null when there is none / no Supabase. */
export async function fetchRemote() {
  if (!supabase) return null;
  try {
    const userId = await ensureUserId();
    if (!userId) return null;
    const { data, error } = await supabase.from("ledger").select("entries, settings, world").eq("user_id", userId).maybeSingle();
    if (error || !data) return null;
    return rowToState(data);
  } catch {
    return null;
  }
}

export const lastSavedAt = () => lastSaved;
export const hasPendingSync = () => !!pendingState;

export async function saveState(state) {
  const stamped = { ...state, savedAt: Date.now() };
  lastSaved = stamped.savedAt;
  writeLocal(stamped);
  if (!supabase) return;
  pendingState = stamped;
  if (syncStatus === "ok") setSyncStatus("saving");
  if (!syncTimer) {
    syncTimer = setTimeout(() => {
      syncTimer = null;
      flushRemote();
    }, SYNC_DEBOUNCE_MS);
  }
}

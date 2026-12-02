import React, { useState } from "react";
import { C, btn, ghostBtn, input, label, linkBtn, note } from "../theme";
import { saveToAccount, sendSignInLink, signOut } from "../storage";

const looksLikeEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

/*
  Accounts, so the same ledger opens on a phone and a laptop.
  - This browser's ledger → "save to my email": the anonymous user gets an email, same data.
  - Another device → "sign in": a link by email; blocks already in that browser are merged in.
*/
export default function AccountPanel({ account, onChanged }) {
  const [email, setEmail] = useState("");
  const [mode, setMode] = useState(null); // "save" | "signin"
  const [sent, setSent] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (!account?.configured) return null;

  const run = async (fn, what) => {
    if (!looksLikeEmail(email)) return setErr("That doesn't look like an email address.");
    setErr("");
    setBusy(true);
    try {
      await fn(email);
      setSent(what);
      onChanged?.();
    } catch (e) {
      const msg = String(e?.message || e);
      setErr(
        /already been registered|already registered|exists/i.test(msg)
          ? "That email already has a ledger. Use “sign in” instead, and this browser's blocks will be added to it."
          : /rate limit|too many/i.test(msg)
            ? "Too many emails in a short time. Wait a few minutes and try again."
            : msg
      );
    } finally {
      setBusy(false);
    }
  };

  const box = { border: `1.5px solid ${C.ink}`, background: C.paper, padding: "12px 14px", marginTop: 8 };

  return (
    <div id="account" data-testid="account-panel">
      <div style={{ ...label, color: C.ink }}>Account & devices</div>
      {!account.isAnonymous ? (
        <div style={box}>
          <div style={{ fontSize: 13 }}>
            Signed in as <b>{account.email}</b>. Open Workledger on any phone or laptop and sign in with this email to see the same ledger.
          </div>
          <button
            style={{ ...ghostBtn(C.red, C.red), padding: "6px 12px", marginTop: 10 }}
            onClick={async () => {
              if (!window.confirm("Sign out on this device? Your ledger stays in your account; sign back in to see it.")) return;
              await signOut();
              window.location.reload();
            }}
          >
            Sign out on this device
          </button>
        </div>
      ) : (
        <div style={box}>
          {account.pendingEmail && !sent && (
            <div style={{ fontSize: 12, color: C.gold, marginBottom: 8 }}>
              Waiting for you to confirm <b>{account.pendingEmail}</b>. Tap the link in that email (open it in this browser).
            </div>
          )}
          {sent ? (
            <div data-testid="account-sent" style={{ fontSize: 13, lineHeight: 1.5 }}>
              <b>Check {email.trim()}.</b>{" "}
              {sent === "save"
                ? "Tap the link in the email to confirm. Your ledger stays exactly as it is, now tied to your email."
                : "Tap the link in the email, ideally in this same browser. Anything already logged here gets added to your account."}{" "}
              <button style={linkBtn} onClick={() => setSent("")}>
                use another email
              </button>
            </div>
          ) : (
            <>
              <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                Right now this ledger only lives in <b>this browser</b>. Tie it to your email to open the same ledger on your phone and laptop.
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <button data-testid="account-save" style={{ ...btn(mode === "save" ? C.ink : "transparent", mode === "save" ? C.paper : C.ink), border: `1.5px solid ${C.ink}`, padding: "7px 12px" }} onClick={() => setMode("save")}>
                  Save this ledger to my email
                </button>
                <button data-testid="account-signin" style={{ ...btn(mode === "signin" ? C.ink : "transparent", mode === "signin" ? C.paper : C.ink), border: `1.5px solid ${C.ink}`, padding: "7px 12px" }} onClick={() => setMode("signin")}>
                  I already have one: sign in
                </button>
              </div>
              {mode && (
                <div style={{ display: "flex", gap: 10, marginTop: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                  <input
                    autoFocus
                    type="email"
                    aria-label="Email"
                    style={{ ...input, flex: "1 1 220px", width: "auto" }}
                    value={email}
                    placeholder="you@example.com"
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && run(mode === "save" ? saveToAccount : sendSignInLink, mode)}
                  />
                  <button
                    style={{ ...btn(C.stamp, C.paper), padding: "8px 14px" }}
                    disabled={busy}
                    onClick={() => run(mode === "save" ? saveToAccount : sendSignInLink, mode)}
                  >
                    {busy ? "Sending…" : "Email me a link"}
                  </button>
                </div>
              )}
              <div style={{ ...note, marginTop: 8 }}>
                First time? Save on the device that has your history, then sign in with the same email on the others.
              </div>
            </>
          )}
          {err && <div style={{ fontSize: 12, color: C.red, marginTop: 8 }}>{err}</div>}
        </div>
      )}
    </div>
  );
}

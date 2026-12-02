// Little nudges for the timer: a chime, a buzz, a system notification, and
// keeping the screen awake during a sprint. All best-effort and silent on failure.

let ctx = null;

/** Three soft rising notes. */
export function chime() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = ctx.currentTime + 0.02;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.18 + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + i * 0.18);
      o.stop(t0 + i * 0.18 + 0.55);
    });
  } catch {
    /* no audio */
  }
}

/** Browsers only allow audio after a user gesture; call this from a click so the later chime can play. */
export function primeAudio() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
  } catch {
    /* ignore */
  }
}

export function buzz() {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* ignore */
  }
}

export function askToNotify() {
  try {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
  } catch {
    /* ignore */
  }
}

export async function notify(title, body) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg?.showNotification) reg.showNotification(title, { body, icon: "/icon-192.png", tag: "workledger-timer" });
    else new Notification(title, { body, icon: "/icon-192.png", tag: "workledger-timer" });
  } catch {
    /* ignore */
  }
}

let lock = null;
export async function keepAwake(on) {
  try {
    if (on && !lock && navigator.wakeLock && document.visibilityState === "visible") {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener?.("release", () => (lock = null));
    } else if (!on && lock) {
      await lock.release();
      lock = null;
    }
  } catch {
    lock = null;
  }
}

"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { describePushError, enablePush, pushError, pushSupported, subscribeDevice } from "@/lib/push-client";

type State = "loading" | "unsupported" | "ios-install" | "default" | "granted" | "denied" | "error";

const SNOOZE_KEY = "push-prompt-snoozed";
const SNOOZE_MS = 3 * 86400000;

const snoozed = () => {
  try {
    return Date.now() - Number(localStorage.getItem(SNOOZE_KEY) || 0) < SNOOZE_MS;
  } catch {
    return false;
  }
};

function currentState(): State {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const installed =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !installed) return "ios-install"; // iOS only allows push in installed apps
  if (!pushSupported()) return "unsupported";
  return Notification.permission as State;
}

export default function EnableNotifications() {
  const [state, setState] = useState<State>("loading");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testResult, setTestResult] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.resolve();
      const s = currentState();
      if (s === "granted") {
        try {
          await subscribeDevice(); // also moves the device to whoever just signed in
        } catch (e) {
          console.error("[push] could not restore subscription:", e);
          if (active) {
            setReason(describePushError(e));
            setState("error");
          }
          return;
        }
      }
      if (!active) return;
      setState(s);
      if ((s === "default" || s === "ios-install") && !snoozed()) setOpen(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const allow = async () => {
    setBusy(true);
    const result = await enablePush();
    setBusy(false);
    setState(result);
    setReason(result === "error" ? pushError() : "");
    if (result === "granted") setOpen(false);
    if (result === "default") later(); // browser prompt was closed without a choice
  };

  const later = () => {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
    } catch {}
    setOpen(false);
  };

  const sendTest = async () => {
    setBusy(true);
    setTestResult("Sending…");
    try {
      await subscribeDevice(); // re-saves this device if the server lost it
      const json = await (await fetch("/api/push/test", { method: "POST" })).json();
      setTestResult(json.message || json.error || "The test failed.");
    } catch (err) {
      console.error("[push] test failed:", err);
      setTestResult(describePushError(err));
    }
    setBusy(false);
  };

  if (state === "loading") return null;

  if (state === "granted")
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <button
          type="button"
          onClick={sendTest}
          disabled={busy}
          className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
        >
          Test notification
        </button>
        {testResult && <span role="status" className="text-xs text-stone-600">{testResult}</span>}
      </div>
    );

  const help: Partial<Record<State, string>> = {
    unsupported: "This browser can't show notifications. Try Chrome, Edge, Firefox or Safari.",
    "ios-install": "On iPhone or iPad: tap Share, choose Add to Home Screen, then open the app from there.",
    denied: "Notifications are blocked. Tap the lock icon next to the address (or open app settings), allow Notifications, then reload.",
    error: `Notifications could not be turned on. ${reason || "Check your connection and try again."}`,
  };

  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
      >
        {state === "denied" ? "Notifications blocked: how to fix" : "Turn on notifications"}
      </button>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[110] flex items-end justify-center bg-stone-950/50 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="push-title">
            <div className="w-full rounded-t-2xl bg-white p-6 text-black shadow-2xl sm:max-w-sm sm:rounded-2xl">
              <h2 id="push-title" className="text-lg font-semibold">Turn on notifications</h2>
              <p className="mt-1 text-sm text-stone-600">
                Get an alert on this device when a lead is assigned to you, a message arrives, or a meeting changes.
              </p>
              {help[state] && (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{help[state]}</p>
              )}
              <div className="mt-5 flex gap-2">
                <button type="button" onClick={later} className="flex-1 rounded-lg border border-stone-200 px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50">
                  {state === "default" || state === "error" ? "Not now" : "Close"}
                </button>
                {(state === "default" || state === "error") && (
                  <button type="button" onClick={allow} disabled={busy} className="flex-1 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
                    {busy ? "Waiting…" : "Allow"}
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

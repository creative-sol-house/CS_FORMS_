"use client";

import { useEffect, useState } from "react";
import { enablePush, savePushSubscription } from "@/lib/push-client";

type State =
  | "loading"
  | "unsupported"
  | "default"
  | "granted"
  | "denied"
  | "error";

export default function EnableNotifications() {
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    let active = true;
    async function initialize() {
      await Promise.resolve();
      if (!active) return;

      if (
        !("Notification" in window) ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window)
      ) {
        setState("unsupported");
        return;
      }

      if (Notification.permission === "denied") {
        setState("denied");
        return;
      }

      if (Notification.permission !== "granted") {
        setState("default");
        return;
      }

      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (!active) return;
        if (!subscription) {
          setState("default");
          return;
        }

        await savePushSubscription(subscription);
        if (active) setState("granted");
      } catch (error) {
        console.error("[push] could not restore saved subscription:", error);
        if (active) setState("error");
      }
    }

    void initialize();
    return () => {
      active = false;
    };
  }, []);

  async function handleClick() {
    const result = await enablePush();
    setState(result);
  }

  if (state === "loading" || state === "granted") return null; // hide once enabled

  if (state === "unsupported") {
    return (
      <p className="max-w-sm text-xs sm:text-sm text-gray-600">
          Notifications aren&apos;t available in this browser. On iPhone or iPad,
          add this app to your Home Screen and open it there.
      </p>
    );
  }

  if (state === "denied") {
    return (
      <p className="max-w-sm text-xs sm:text-sm text-red-600">
        Notifications are blocked. Allow them in your browser or app settings, then reload.
      </p>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      {state === "error" && (
        <p role="status" className="max-w-sm text-xs text-red-600">
          Could not enable notifications. Check your connection and try again.
        </p>
      )}
      <button
        type="button"
        onClick={handleClick}
        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
      >
        {state === "error" ? "Retry notifications" : "🔔 Enable notifications"}
      </button>
    </div>
  );
}
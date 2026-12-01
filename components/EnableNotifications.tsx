"use client";

import { useEffect, useState } from "react";
import { enablePush } from "@/lib/push-client";

type State = "loading" | "unsupported" | "default" | "granted" | "denied";

export default function EnableNotifications() {
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setState("unsupported");
      return;
    }
    setState(Notification.permission as State);
  }, []);

  async function handleClick() {
    const result = await enablePush();
    setState(result === "granted" ? "granted" : result === "denied" ? "denied" : "unsupported");
  }

  if (state === "loading" || state === "granted") return null; // hide once enabled

  if (state === "unsupported") {
    return (
      <p className="text-sm text-gray-500">
        Notifications aren't supported here. On iPhone, tap Share → Add to Home Screen, then open the app from your home screen.
      </p>
    );
  }

  if (state === "denied") {
    return (
      <p className="text-sm text-red-500">
        Notifications are blocked. Enable them in your browser/site settings, then reload.
      </p>
    );
  }

  return (
    <button
      onClick={handleClick}
      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
    >
      🔔 Enable notifications
    </button>
  );
}
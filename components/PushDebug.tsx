"use client";

import { useState } from "react";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function PushDebug() {
  const [log, setLog] = useState<string[]>([]);
  const add = (m: string) => setLog((l) => [...l, m]);

  async function run() {
    setLog([]);
    try {
      add("1. serviceWorker supported: " + ("serviceWorker" in navigator));
      add("2. PushManager supported: " + ("PushManager" in window));
      add("3. permission: " + Notification.permission);

      const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      add("4. VAPID key in build: " + (vapid ? "YES (" + vapid.length + " chars)" : "NO ❌"));
      if (!vapid) return;

      const swRes = await fetch("/sw.js", { cache: "no-store" });
      add("5. /sw.js status: " + swRes.status + " type: " + swRes.headers.get("content-type"));

      const reg = await navigator.serviceWorker.register("/sw.js");
      add("6. SW registered, scope: " + reg.scope);
      await navigator.serviceWorker.ready;
      add("7. SW ready ✅");

      let sub = await reg.pushManager.getSubscription();
      add("8. existing browser subscription: " + (sub ? "yes" : "no"));
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapid),
        });
        add("9. new subscription created ✅");
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(sub),
      });
      add("10. save API: " + res.status + " " + (await res.text()));
    } catch (e: any) {
      add("❌ FAILED: " + (e?.name || "") + " " + (e?.message || e));
    }
  }

  return (
    <div className="m-3 rounded-lg border p-3 text-xs">
      <button onClick={run} className="rounded bg-purple-600 px-3 py-2 text-white">
        Run push debug
      </button>
      <pre className="mt-2 whitespace-pre-wrap">{log.join("\n")}</pre>
    </div>
  );
}
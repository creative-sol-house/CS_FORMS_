function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function enablePush(): Promise<"granted" | "denied" | "unsupported" | "error"> {
  try {
    if (
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      return "unsupported";
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") return "denied";

    const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapid) throw new Error("NEXT_PUBLIC_VAPID_PUBLIC_KEY is missing in the client build");

    const reg = await navigator.serviceWorker.register("/sw.js");

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid),
      });
    }

    await savePushSubscription(sub);
    return "granted";
  } catch (err) {
    console.error("[push] FAILED:", err);
    return "error";
  }
}

export async function savePushSubscription(subscription: PushSubscription): Promise<void> {
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(subscription),
  });
  if (!res.ok) {
    throw new Error(`Saving push subscription failed: ${res.status}`);
  }
}
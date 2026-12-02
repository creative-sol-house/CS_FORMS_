function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function enablePush(): Promise<"granted" | "denied" | "unsupported" | "error"> {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";

    const permission = await Notification.requestPermission();
    console.log("[push] permission:", permission);
    if (permission !== "granted") return "denied";

    const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    console.log("[push] vapid key present:", !!vapid);
    if (!vapid) throw new Error("NEXT_PUBLIC_VAPID_PUBLIC_KEY is missing in the client build");

    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    console.log("[push] service worker ready, scope:", reg.scope);

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid),
      });
      console.log("[push] new browser subscription created");
    }

    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(sub),
    });
    console.log("[push] subscribe API status:", res.status, await res.text());
    if (!res.ok) throw new Error("Subscribe API failed: " + res.status);

    return "granted";
  } catch (err) {
    console.error("[push] FAILED:", err);
    return "error";
  }
}
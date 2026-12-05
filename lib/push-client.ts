export type PushResult = "granted" | "denied" | "default" | "unsupported" | "error";

export const pushSupported = () =>
  "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Subscribe this device (permission must already be granted) and store it for the signed-in user. */
export async function subscribeDevice(): Promise<ServiceWorkerRegistration> {
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapid) throw new Error("NEXT_PUBLIC_VAPID_PUBLIC_KEY is missing in the client build");
  const key = urlBase64ToUint8Array(vapid);

  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready; // subscribing needs an active worker

  let sub = await reg.pushManager.getSubscription();
  // A subscription made with an older server key can never receive anything
  const oldKey = sub?.options.applicationServerKey;
  if (sub && oldKey && new Uint8Array(oldKey).join() !== key.join()) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });

  await savePushSubscription(sub);
  return reg;
}

/** Must be called from a click, so the browser shows its permission prompt. */
export async function enablePush(): Promise<PushResult> {
  try {
    if (!pushSupported()) return "unsupported";
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return permission;

    const reg = await subscribeDevice();
    await reg.showNotification("Notifications are on", {
      body: "You'll be told about new leads, assignments, messages and meetings.",
      icon: "/icons/icon-192-v3.png",
    });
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
  if (!res.ok) throw new Error(`Saving push subscription failed: ${res.status}`);
}

/** Call before sign-out so this device stops receiving that user's alerts. */
export async function disablePush(): Promise<void> {
  try {
    if (!pushSupported()) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    });
    await sub.unsubscribe();
  } catch (err) {
    console.error("[push] could not unsubscribe:", err);
  }
}

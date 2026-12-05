export type PushResult = "granted" | "denied" | "default" | "unsupported" | "error";

export const pushSupported = () =>
  "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;

let lastError = "";
/** Why the last attempt failed, in words the user can act on. */
export const pushError = () => lastError;

export function describePushError(err: unknown): string {
  const { name, message } = err as Error;
  if (name === "AbortError" && /push service/i.test(message))
    return "This device's push service refused the registration. Turn off any VPN or data saver, check Google Play services is on, then try again.";
  return message || name || "Unknown error";
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Subscribe this device (permission must already be granted) and store it for the signed-in user. */
export async function subscribeDevice(): Promise<ServiceWorkerRegistration> {
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapid) throw new Error("NEXT_PUBLIC_VAPID_PUBLIC_KEY is missing from this build. Add it in your hosting settings and deploy again.");
  // Hosting dashboards often keep the quotes or spaces pasted around a value
  const badKey = "NEXT_PUBLIC_VAPID_PUBLIC_KEY is not a valid public key. Check its value in your hosting settings and deploy again.";
  let key: Uint8Array<ArrayBuffer>;
  try {
    key = urlBase64ToUint8Array(vapid.replace(/["'\s]/g, ""));
  } catch {
    throw new Error(badKey);
  }
  if (key.length !== 65) throw new Error(badKey);

  await navigator.serviceWorker.register("/sw.js");
  // Subscribing needs an active worker; don't wait forever if it failed to install
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The app's background service didn't start. Close the app, open it again and retry.")), 10000)),
  ]);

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
    // The device is registered at this point, so a failed welcome message isn't an error
    await reg
      .showNotification("Notifications are on", {
        body: "You'll be told about new leads, assignments, messages and meetings.",
        icon: "/icons/icon-192-v4.png",
      })
      .catch((err) => console.error("[push] welcome notification:", err));
    return "granted";
  } catch (err) {
    console.error("[push] FAILED:", err);
    lastError = describePushError(err);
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
  if (res.status === 401) throw new Error("Your session has ended. Sign out, sign in again and retry.");
  if (!res.ok) throw new Error(`The server couldn't save this device (error ${res.status}).`);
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

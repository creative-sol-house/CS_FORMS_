"use client";
import { useEffect, useState } from "react";
import type { BeforeInstallPromptEvent } from "@/lib/pwa";

export default function SwRegister() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const onNetwork = () => setOffline(!navigator.onLine);
    onNetwork();
    window.addEventListener("online", onNetwork);
    window.addEventListener("offline", onNetwork);

    // A tapped notification asks an already-open app to show that lead
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "open") window.location.assign(e.data.url);
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onMessage);
      navigator.serviceWorker.register("/sw.js").catch(console.error);
      navigator.serviceWorker.ready.then((reg) => {
        const urls = performance
          .getEntriesByType("resource")
          .map((r) => r.name)
          .filter((n) => n.startsWith(`${location.origin}/_next/static/`));
        if (location.pathname === "/" || location.pathname.startsWith("/sol-ad-dash")) urls.push(location.pathname);
        reg.active?.postMessage({ type: "cache", urls });
      });
    }

    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__installPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new Event("install-ready"));
    };
    const onInstalled = () => {
      window.__installPrompt = null;
      window.dispatchEvent(new Event("install-ready"));
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("online", onNetwork);
      window.removeEventListener("offline", onNetwork);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Make room so the banner doesn't cover the page header
  useEffect(() => {
    document.body.style.paddingTop = offline ? "2.5rem" : "";
  }, [offline]);

  return offline ? (
    <div role="status" className="fixed inset-x-0 top-0 z-[120] bg-amber-500 px-4 py-1 text-center text-xs sm:text-sm font-semibold text-stone-900">
      You&apos;re offline. Lead drafts are saved on this device; save them once you&apos;re back online.
    </div>
  ) : null;
}

"use client";
import { useEffect } from "react";
export default function ClearAppBadge() {
  useEffect(() => {
    const clear = () => {
      try { const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> }; void nav.clearAppBadge?.(); } catch {}
      try { navigator.serviceWorker?.controller?.postMessage({ type: "clear-badge" }); } catch {}
    };
    clear();
    const onVis = () => { if (document.visibilityState === "visible") clear(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  return null;
}

"use client";
import { useEffect, useState } from "react";

const MINE = process.env.NEXT_PUBLIC_APP_VERSION ?? "";
const RELOADED_KEY = "milgot-reloaded-for";

async function serverVersion(): Promise<string | null> {
  try {
    const res = await fetch("/api/version", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as { version: string }).version : null;
  } catch {
    return null;
  }
}

/** Reloads once per new version (never in a loop), so buttons never point at files of an old version. */
export async function reloadIfOutdated(): Promise<boolean> {
  const v = await serverVersion();
  if (!v || !MINE || v === MINE) return false;
  if (sessionStorage.getItem(RELOADED_KEY) === v) return false;
  sessionStorage.setItem(RELOADED_KEY, v);
  window.location.reload();
  return true;
}

/**
 * Keeps an app that stays open on the phone working:
 * - when a new version was deployed, the page reloads itself (on return to the app, and every few minutes);
 * - when a link does not respond (old version, or the free server waking up), a notice appears and,
 *   if nothing happened after a while, the page is opened directly.
 */
export function AppFreshness() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void reloadIfOutdated();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void reloadIfOutdated();
    }, 5 * 60_000);
    const onChunkError = (e: ErrorEvent | PromiseRejectionEvent) => {
      const msg = String("reason" in e ? (e.reason?.message ?? e.reason) : e.message);
      if (/ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|Failed to find Server Action/i.test(msg)) {
        void reloadIfOutdated().then((r) => {
          if (!r) window.location.reload();
        });
      }
    };

    let pending: { href: string; at: number } | null = null;
    let watch: number | undefined;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      pending = { href: url.href, at: Date.now() };
      window.clearInterval(watch);
      watch = window.setInterval(() => {
        if (!pending) return;
        const here = window.location.href;
        if (here === pending.href || new URL(here).pathname === new URL(pending.href).pathname) {
          pending = null;
          setSlow(false);
          window.clearInterval(watch);
          return;
        }
        const waited = Date.now() - pending.at;
        if (waited > 2500) setSlow(true);
        if (waited > 2500 && waited < 3000) void reloadIfOutdated();
        if (waited > 20_000) {
          // Still nothing: open the page directly instead of waiting for the in-app navigation.
          const href = pending.href;
          pending = null;
          window.clearInterval(watch);
          window.location.href = href;
        }
      }, 250);
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("error", onChunkError);
    window.addEventListener("unhandledrejection", onChunkError);
    document.addEventListener("click", onClick, true);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(watch);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("error", onChunkError);
      window.removeEventListener("unhandledrejection", onChunkError);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  if (!slow) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-4 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
      טוען… אם האפליקציה לא הייתה בשימוש זמן מה, השרת מתעורר וזה עשוי לקחת עד דקה.
    </div>
  );
}

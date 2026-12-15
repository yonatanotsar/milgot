"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** רושם את ה-service worker (רק בסביבת ייצור, כדי לא להפריע לפיתוח). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** כרטיס "התקנה במסך הבית" — כפתור התקנה באנדרואיד/כרום, והוראות באייפון. */
export function InstallAppCard({ hideWhenInstalled = false }: { hideWhenInstalled?: boolean }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [state, setState] = useState<"loading" | "installed" | "ios" | "prompt" | "manual">("loading");

  useEffect(() => {
    if (isStandalone()) return setState("installed");
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setState(ios ? "ios" : "manual");
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPromptEvent); setState("prompt"); };
    const onInstalled = () => setState("installed");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (state === "loading" || (hideWhenInstalled && state === "installed")) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5" data-testid="install-card">
      <div className="flex items-start gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-14 w-14 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">התקנת האפליקציה במסך הבית</h2>
          {state === "installed" && <p className="mt-1 text-sm text-green-700">האפליקציה מותקנת ופועלת ממסך הבית ✓</p>}
          {state === "prompt" && (
            <>
              <p className="mt-1 text-sm text-slate-600">אפשר להוסיף את "מלגות" למסך הבית ולפתוח אותה כמו כל אפליקציה, במסך מלא.</p>
              <button
                type="button"
                className="mt-3 rounded-lg bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-700"
                onClick={async () => {
                  if (!prompt) return;
                  await prompt.prompt();
                  const { outcome } = await prompt.userChoice;
                  setPrompt(null);
                  setState(outcome === "accepted" ? "installed" : "manual");
                }}
              >
                התקנה במסך הבית
              </button>
            </>
          )}
          {state === "ios" && (
            <ol className="mt-2 list-decimal space-y-1 pr-5 text-sm text-slate-700">
              <li>פתח/י את האתר בדפדפן <span className="ltr">Safari</span>.</li>
              <li>הקש/י על כפתור השיתוף (ריבוע עם חץ למעלה) בתחתית המסך.</li>
              <li>בחר/י "הוספה למסך הבית" ואז "הוסף".</li>
            </ol>
          )}
          {state === "manual" && (
            <ol className="mt-2 list-decimal space-y-1 pr-5 text-sm text-slate-700">
              <li>באנדרואיד: פתח/י את תפריט הדפדפן (שלוש הנקודות ⋮).</li>
              <li>בחר/י "התקנת אפליקציה" או "הוספה למסך הבית".</li>
              <li>במחשב: לחץ/י על סמל ההתקנה בשורת הכתובת של <span className="ltr">Chrome</span> או <span className="ltr">Edge</span>.</li>
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

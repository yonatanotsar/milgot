"use client";

import { useState } from "react";

/**
 * Copies a ready prompt and opens Claude in a new tab, so AI help works under the user's own Claude
 * subscription without an API key. The answer is pasted back by the user and still needs their approval.
 */
export function CopyToClaude({ prompt, label = "כתיבה בעזרת Claude", hint }: { prompt: string; label?: string; hint?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <div className="rounded-lg border border-dashed border-brand-200 bg-brand-50/40 p-3 text-sm" data-testid="copy-to-claude">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded-lg border border-brand-600 bg-white px-3 py-1.5 font-medium text-brand-700 hover:bg-brand-50"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(prompt);
              setState("copied");
            } catch {
              setState("failed");
            }
            window.open("https://claude.ai/new", "_blank", "noopener");
          }}
        >
          {label}
        </button>
        <span className="text-xs text-slate-600">
          {state === "copied"
            ? "ההנחיה הועתקה. הדביקו אותה ב-Claude, ואת התשובה הדביקו בחזרה כאן."
            : state === "failed"
              ? "ההעתקה האוטומטית לא הצליחה. העתיקו את ההנחיה ידנית מהתיבה למטה."
              : (hint ?? "מעתיק הנחיה מוכנה ופותח את Claude (במסגרת המנוי שלך). פרטים מזהים אינם נכללים.")}
        </span>
      </div>
      <details className="mt-2" open={state === "failed"}>
        <summary className="cursor-pointer text-xs text-brand-700">הצגת ההנחיה</summary>
        <textarea readOnly dir="auto" value={prompt} className="user-content mt-2 h-40 w-full rounded border border-slate-200 bg-white p-2 text-xs" onFocus={(e) => e.currentTarget.select()} />
      </details>
    </div>
  );
}

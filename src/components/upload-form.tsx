"use client";
import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui";

const MAX = 15 * 1024 * 1024;

/** Sends what went wrong in the browser to the server log (no file contents or personal details). */
function report(stage: string, err: unknown, extra: Record<string, unknown> = {}) {
  const e = err as { name?: string; message?: string };
  fetch("/api/client-error", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: `upload:${stage}`, message: `${e?.name ?? ""}: ${e?.message ?? String(err)} ${JSON.stringify(extra)}` }),
  }).catch(() => undefined);
}

/**
 * Uploads through /api/documents/upload with fetch, so a slow phone connection, a server that is waking up
 * or an expired login shows a clear message on this page instead of the generic error screen.
 */
export function UploadForm({ back, children }: { back: string; children: ReactNode }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendAsJson(fd: FormData): Promise<{ ok?: string; error?: string; login?: boolean } | null> {
    const file = fd.get("file") as File;
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const res = await fetch("/api/documents/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ type: fd.get("type"), notes: fd.get("notes"), fileName: file.name, mimeType: file.type, data: btoa(bin) }),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: string; error?: string };
    if (res.ok && body.ok) return { ok: body.ok };
    if (res.status === 401) return { error: body.error, login: true };
    return { error: body.error ?? `ההעלאה נכשלה (קוד ${res.status}). נסו שוב.` };
  }

  async function send(fd: FormData) {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch("/api/documents/upload", { method: "POST", body: fd, credentials: "same-origin" });
        const body = (await res.json().catch(() => ({}))) as { ok?: string; error?: string };
        if (res.ok && body.ok) return { ok: body.ok };
        if (res.status === 401) return { error: body.error ?? "פג תוקף ההתחברות. יש להתחבר מחדש.", login: true };
        if (res.status >= 500 && attempt < 2) throw new Error("retry");
        return { error: body.error ?? `ההעלאה נכשלה (קוד ${res.status}). נסו שוב.` };
      } catch (err) {
        if ((err as Error).message !== "retry") report("send", err, { attempt, online: navigator.onLine });
        // Network failure or a server that is still starting up (free hosting sleeps when idle): wait and retry once.
        if (attempt === 2) {
          // Second try: the same file as JSON (some phone/network combinations fail only on multipart uploads).
          const viaJson = await sendAsJson(fd).catch((e2) => {
            report("send-json", e2, { online: navigator.onLine });
            return null;
          });
          if (viaJson) return viaJson;
        }
        if (attempt >= 2) return { error: "לא הצלחנו להגיע לשרת. ייתכן שהוא מתעורר משינה — המתינו כחצי דקה ונסו שוב." };
        await new Promise((r) => setTimeout(r, 8000));
      }
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return setError("לא נבחר קובץ להעלאה");
    if (file.size > MAX) return setError(`הקובץ גדול מדי (${(file.size / 1024 / 1024).toFixed(1)}MB). המקסימום הוא 15MB — אפשר לצלם מחדש באיכות נמוכה יותר או לשמור כ-PDF.`);
    // Read the file now: on some phones a file picked from another app can no longer be read later,
    // which otherwise looks like a network error.
    let bytes: ArrayBuffer;
    try {
      bytes = await file.arrayBuffer();
    } catch (err) {
      report("read", err, { size: file.size, type: file.type });
      return setError("הטלפון לא מאפשר לקרוא את הקובץ שנבחר. בחרו אותו שוב (רצוי מתיקיית ההורדות או מ\"הקבצים שלי\") ונסו שוב.");
    }
    fd.set("file", new File([bytes], file.name || "document", { type: file.type }));
    setBusy(true);
    const r = await send(fd);
    setBusy(false);
    if ("ok" in r && r.ok) {
      const url = new URL(back, window.location.origin);
      url.searchParams.set("ok", r.ok);
      form.current?.reset();
      router.push(url.pathname + url.search + url.hash);
      router.refresh();
      return;
    }
    if ("login" in r && r.login) return router.push("/login");
    setError(r.error ?? "ההעלאה נכשלה");
  }

  return (
    <form ref={form} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-4 sm:items-end">
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-4">
          {error}
        </p>
      )}
      {children}
      <Button type="submit" disabled={busy}>
        {busy ? "מעלה…" : "העלאה"}
      </Button>
    </form>
  );
}

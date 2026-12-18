"use client";
import { useState } from "react";
import { createUploadTokenAction, revokeUploadTokensAction } from "@/app/actions";
import { Button, Card, CardTitle } from "./ui";

/** Lets the user hand Claude a code that can only upload documents to this account, for one hour. */
export function UploadCodeCard() {
  const [code, setCode] = useState<{ token: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardTitle>קוד העלאה עבור Claude</CardTitle>
      <p className="text-sm text-slate-600">
        קוד שמאפשר ל-Claude להעלות מסמכים לחשבון שלך (למשל מסמכים שמצא במייל), בלי למסור לו את הסיסמה. הקוד מאפשר רק העלאה — לא
        צפייה במסמכים או בפרטים שלך — ותקף לשעה אחת. מסמכים שיועלו יחכו לאימות שלך.
      </p>
      {code ? (
        <div className="mt-3 space-y-2">
          <code dir="ltr" className="block break-all rounded-lg bg-slate-100 p-3 text-sm">
            {code.token}
          </code>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(code.token).catch(() => undefined);
                setCopied(true);
              }}
            >
              {copied ? "הועתק ✓" : "העתקת הקוד"}
            </Button>
          </div>
          <p className="text-xs text-slate-500">
            הדביקו את הקוד בשיחה עם Claude. תקף עד {new Date(code.expiresAt).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}.
          </p>
        </div>
      ) : (
        <Button
          type="button"
          className="mt-3"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setCode(await createUploadTokenAction());
            setBusy(false);
          }}
        >
          {busy ? "יוצר…" : "יצירת קוד העלאה"}
        </Button>
      )}
      <form action={revokeUploadTokensAction} className="mt-3">
        <button className="text-sm text-slate-500 underline">ביטול כל קודי ההעלאה</button>
      </form>
    </Card>
  );
}

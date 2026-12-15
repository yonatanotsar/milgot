"use client";
import { useState } from "react";

/** File picker with a Hebrew label (the browser's native control may show English text). */
export function FileInput({ id, name, accept, required }: { id: string; name: string; accept?: string; required?: boolean }) {
  const [fileName, setFileName] = useState<string | null>(null);
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm hover:bg-slate-50">
      <span className="rounded-md bg-slate-100 px-3 py-1 font-medium text-slate-800">בחירת קובץ</span>
      <span dir="auto" className="user-content truncate text-slate-600">
        {fileName ?? "לא נבחר קובץ"}
      </span>
      <input
        id={id}
        name={name}
        type="file"
        accept={accept}
        required={required}
        className="sr-only"
        onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
      />
    </label>
  );
}

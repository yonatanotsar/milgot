"use client";

import { useState } from "react";
import { FIELD } from "./ui";

/** Israeli date input: digits only, slashes are added automatically (DD/MM/YYYY). */
export function DateInput({ id, name, defaultValue }: { id: string; name: string; defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue ?? "");
  return (
    <input
      id={id}
      name={name}
      value={value}
      inputMode="numeric"
      autoComplete="off"
      placeholder="יום/חודש/שנה"
      maxLength={10}
      dir="ltr"
      className={`${FIELD} text-right`}
      onChange={(e) => {
        const raw = e.target.value;
        // When deleting, don't fight the user.
        if (raw.length < value.length) return setValue(raw);
        // A separator typed after a single digit means "3/" → "03/".
        const parts = raw.split(/[/.\-\s]/);
        const d = parts
          .map((p, i) => {
            const digits = p.replace(/\D/g, "");
            return i < parts.length - 1 && i < 2 && digits.length === 1 ? `0${digits}` : digits;
          })
          .join("")
          .slice(0, 8);
        const out = d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
        setValue(out);
      }}
    />
  );
}

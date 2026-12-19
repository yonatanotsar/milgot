"use client";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "./ui";
import type { ComponentProps } from "react";

/**
 * A form submit button. With `confirm`, the first tap only asks for confirmation inside the page and
 * a second tap submits. The browser's own confirm dialog is not used: installed apps on phones can
 * block it silently, which made the button look dead.
 */
export function SubmitButton({
  children,
  pendingText = "מעבד…",
  confirm,
  ...p
}: ComponentProps<typeof Button> & { pendingText?: string; confirm?: string }) {
  const { pending } = useFormStatus();
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 8000);
    return () => clearTimeout(t);
  }, [armed]);

  const button = (
    <Button
      {...p}
      type="submit"
      disabled={pending || p.disabled}
      onClick={(e) => {
        if (confirm && !armed) {
          e.preventDefault();
          setArmed(true);
        }
      }}
    >
      {pending ? pendingText : armed ? "כן, לאשר" : children}
    </Button>
  );
  if (!confirm) return button;
  return (
    <div className="space-y-2">
      {armed && !pending && (
        <p
          role="alert"
          className="rounded-md bg-amber-50 p-2 text-sm text-amber-900"
        >
          {confirm} לחצו שוב לאישור.
        </p>
      )}
      {button}
    </div>
  );
}

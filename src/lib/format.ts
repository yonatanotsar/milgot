// Israeli formatting helpers: dates as DD/MM/YYYY (Asia/Jerusalem), money in ₪ unless another currency is stated.

const TZ = "Asia/Jerusalem";

function parts(d: Date) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return p as Record<string, string>;
}

function toDate(input: Date | string | null | undefined): Date | null {
  if (!input) return null;
  if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
  // Plain YYYY-MM-DD dates are calendar dates: format them without timezone shifting.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  const d = new Date(input);
  return isNaN(d.getTime()) ? null : d;
}

export function formatDate(input: Date | string | null | undefined, fallback = "לא צוין"): string {
  const d = toDate(input);
  if (!d) return fallback;
  const p = parts(d);
  return `${p.day}/${p.month}/${p.year}`;
}

export function formatDateTime(input: Date | string | null | undefined, fallback = "לא צוין"): string {
  const d = toDate(input);
  if (!d) return fallback;
  const p = parts(d);
  return `${p.day}/${p.month}/${p.year} ${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}

/** Parses DD/MM/YYYY (or DD.MM.YYYY / YYYY-MM-DD) into YYYY-MM-DD. Returns null on invalid input. */
export function parseIsraeliDate(input: string): string | null {
  const s = input.trim().replace(/\s+/g, "");
  // Also accept digits only (31012024) and dots/dashes/spaces as separators.
  let m = /^(\d{2})(\d{2})(\d{4})$/.exec(s) ?? /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(s);
  let y: number, mo: number, d: number;
  if (m) {
    d = +m[1];
    mo = +m[2];
    y = +m[3];
  } else {
    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    y = +m[1];
    mo = +m[2];
    d = +m[3];
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function todayIso(): string {
  const p = parts(new Date());
  return `${p.year}-${p.month}-${p.day}`;
}

/** Whole days from today (Israel time) until the given date. Negative = past. */
export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null;
  const a = toDate(todayIso());
  const b = toDate(date);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export function formatMoney(amount: number | null | undefined, currency = "ILS"): string {
  if (amount === null || amount === undefined) return "לא צוין";
  try {
    return new Intl.NumberFormat("he-IL", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${amount.toLocaleString("he-IL")} ${currency}`;
  }
}

export function formatAmountRange(min: number | null, max: number | null, currency = "ILS", text?: string | null): string {
  if (min && max && min !== max) return `${formatMoney(min, currency)} – ${formatMoney(max, currency)}`;
  const v = max ?? min;
  if (v) return formatMoney(v, currency);
  return text ? text : "סכום לא צוין";
}

export function deadlineLabel(date: string | null | undefined): string {
  const n = daysUntil(date);
  if (n === null) return "מועד אחרון לא ידוע";
  if (n < 0) return `המועד עבר (${formatDate(date)})`;
  if (n === 0) return "היום!";
  if (n === 1) return "מחר";
  return `בעוד ${n} ימים`;
}

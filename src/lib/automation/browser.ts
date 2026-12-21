// Browser automation with Playwright: analysing official application forms and submitting complete,
// user-approved applications. Never bypasses CAPTCHA, never logs in on the user's behalf.
import type { Page } from "playwright";
import type { FormField } from "../types";
import { mapLabelToDocumentType, mapLabelToProfileKey } from "./field-map";

const USER_AGENT = "MilgotAssistant/0.1 (personal scholarship application assistant)";

async function withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ userAgent: USER_AGENT, locale: "he-IL" });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    return await fn(page);
  } finally {
    await browser.close();
  }
}

export async function detectCaptcha(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const html = document.documentElement.innerHTML.toLowerCase();
    return (
      !!document.querySelector(".g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey], iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='turnstile']") ||
      html.includes("captcha")
    );
  });
}

export interface FormAnalysis {
  ok: boolean;
  fields: FormField[];
  automationSupport: "auto" | "manual";
  noteHe: string;
  submitSelector: string | null;
}

export async function analyzeForm(url: string): Promise<FormAnalysis> {
  return withPage(async (page) => {
    const res = await page.goto(url, { waitUntil: "domcontentloaded" });
    if (!res || !res.ok()) {
      return { ok: false, fields: [], automationSupport: "manual", noteHe: `לא ניתן לפתוח את דף הבקשה (קוד ${res?.status() ?? "?"}).`, submitSelector: null };
    }
    const captcha = await detectCaptcha(page);
    const raw = await page.evaluate(() => {
      const form = document.querySelector("form");
      if (!form) return null;
      const out: { selector: string; label: string; tag: string; type: string; required: boolean; options: string[]; maxWords: number | null }[] = [];
      const els = Array.from(form.querySelectorAll("input, textarea, select")) as (HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement)[];
      for (const el of els) {
        const type = (el.getAttribute("type") ?? el.tagName.toLowerCase()).toLowerCase();
        if (["hidden", "submit", "button", "reset"].includes(type)) continue;
        const name = el.getAttribute("name");
        const id = el.id;
        const selector = id ? `#${CSS.escape(id)}` : name ? `[name="${name}"]` : "";
        if (!selector) continue;
        let label = "";
        if (id) label = document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent ?? "";
        if (!label) {
          // A label that wraps the field also contains a <select>'s option texts: read it without them.
          const wrap = el.closest("label");
          if (wrap) {
            const copy = wrap.cloneNode(true) as HTMLElement;
            copy.querySelectorAll("select, option, textarea").forEach((n) => n.remove());
            label = copy.textContent ?? "";
          }
        }
        if (!label.trim()) label = el.getAttribute("aria-label") ?? el.getAttribute("placeholder") ?? name ?? "";
        const mw = el.getAttribute("data-max-words");
        out.push({
          selector,
          label: label.replace(/\s+/g, " ").replace("*", "").trim(),
          tag: el.tagName.toLowerCase(),
          type,
          required: el.required || el.getAttribute("aria-required") === "true",
          options: el instanceof HTMLSelectElement ? Array.from(el.options).map((o) => o.value).filter(Boolean) : [],
          maxWords: mw ? parseInt(mw, 10) : null,
        });
      }
      const submit = form.querySelector("button[type=submit], input[type=submit], button:not([type])");
      const submitSelector = submit ? (submit.id ? `#${CSS.escape(submit.id)}` : "form [type=submit]") : null;
      const hasPassword = !!form.querySelector("input[type=password]");
      return { fields: out, submitSelector, hasPassword };
    });
    if (!raw) {
      return { ok: false, fields: [], automationSupport: "manual", noteHe: "לא נמצא טופס בדף הבקשה (ייתכן שנדרשת התחברות או טופס חיצוני).", submitSelector: null };
    }
    const fields: FormField[] = raw.fields.map((f, i) => {
      const key = `f${i}_${f.selector.replace(/[^\w]/g, "")}`.slice(0, 40);
      if (f.type === "file") {
        return { key, labelHe: f.label, labelOriginal: f.label, type: "file", required: f.required, documentType: mapLabelToDocumentType(f.label), selector: f.selector };
      }
      if (f.type === "checkbox") return { key, labelHe: f.label, type: "checkbox", required: f.required, selector: f.selector };
      const profileKey = mapLabelToProfileKey(f.label);
      if (f.tag === "textarea" && !profileKey) {
        return { key, labelHe: f.label, type: "essay", required: f.required, question: f.label, maxWords: f.maxWords ?? undefined, selector: f.selector };
      }
      return {
        key,
        labelHe: f.label,
        type: (f.tag === "select" ? "select" : (["email", "tel", "date", "number"].includes(f.type) ? f.type : f.tag === "textarea" ? "textarea" : "text")) as FormField["type"],
        required: f.required,
        profileKey,
        options: f.options.length ? f.options : undefined,
        selector: f.selector,
      };
    });
    const reasons: string[] = [];
    if (captcha) reasons.push("האתר משתמש ב-CAPTCHA — המערכת אינה עוקפת CAPTCHA ולכן נדרשת הגשה ידנית מודרכת.");
    if (raw.hasPassword) reasons.push("הטופס דורש התחברות לחשבון — יש להתחבר ולהגיש ידנית.");
    if (!raw.submitSelector) reasons.push("לא אותר כפתור שליחה בטופס.");
    const auto = reasons.length === 0;
    return {
      ok: true,
      fields,
      automationSupport: auto ? "auto" : "manual",
      noteHe: auto ? `זוהו ${fields.length} שדות בטופס. ניתן למלא ולהגיש אוטומטית לאחר אישורך.` : reasons.join(" "),
      submitSelector: raw.submitSelector,
    };
  });
}

export interface SubmitResult {
  ok: boolean;
  messageHe: string;
  reference?: string;
  screenshot?: Buffer;
}

export async function submitForm(input: {
  url: string;
  fields: FormField[];
  values: Record<string, string>;
  files: Record<string, string>;
  submitSelector: string;
  successText?: string | null;
}): Promise<SubmitResult> {
  return withPage(async (page) => {
    const res = await page.goto(input.url, { waitUntil: "domcontentloaded" });
    if (!res || !res.ok()) return { ok: false, messageHe: `דף הבקשה אינו זמין (קוד ${res?.status() ?? "?"}).` };
    if (await detectCaptcha(page)) {
      return { ok: false, messageHe: "זוהה CAPTCHA בדף. המערכת אינה עוקפת CAPTCHA — יש להשלים את ההגשה ידנית." };
    }
    for (const f of input.fields) {
      if (!f.selector) continue;
      const loc = page.locator(f.selector).first();
      if ((await loc.count()) === 0) {
        if (f.required) return { ok: false, messageHe: `השדה "${f.labelHe}" לא נמצא בטופס — ייתכן שהטופס השתנה. יש לנתח את הטופס מחדש.` };
        continue;
      }
      if (f.type === "file") {
        const p = input.files[f.key];
        if (p) await loc.setInputFiles(p);
        continue;
      }
      const v = input.values[f.key];
      if (v === undefined || v === "") continue;
      if (f.type === "checkbox") {
        if (v === "true") await loc.check();
      } else if (f.type === "select") {
        await loc.selectOption({ label: v }).catch(() => loc.selectOption(v));
      } else {
        await loc.fill(v);
      }
    }
    await Promise.all([page.waitForLoadState("domcontentloaded").catch(() => undefined), page.locator(input.submitSelector).first().click()]);
    await page.waitForTimeout(1500);
    const body = (await page.textContent("body")) ?? "";
    const screenshot = await page.screenshot({ fullPage: true });
    const success = input.successText ? body.includes(input.successText) : /(התקבלה|נשלחה בהצלחה|תודה|received|thank you|submitted)/i.test(body);
    if (!success) {
      const err = /(שגיאה|error|invalid|נדרש)/i.test(body) ? "האתר החזיר הודעת שגיאה לאחר השליחה." : "לא זוהה אישור קבלה מהאתר.";
      return { ok: false, messageHe: `${err} יש לבדוק ידנית בדף הבקשה.`, screenshot };
    }
    const reference = /(?:מספר\s*(?:פנייה|בקשה|אסמכתא)|reference(?:\s*number)?)[:\s#]*([A-Za-z0-9\-]{3,})/i.exec(body)?.[1];
    return { ok: true, messageHe: "הבקשה נשלחה והאתר אישר את קבלתה.", reference, screenshot };
  });
}

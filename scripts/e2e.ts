// End-to-end test of the complete workflow against a fresh test database, using a real browser.
// Usage: npm run build && npm run test:e2e   (requires PostgreSQL and the milgot_test database)
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, request, type Page } from "playwright";
import { Client } from "pg";

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;
const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://milgot:milgot@localhost:5432/milgot_test";
const OUT = path.resolve("test-results");
const FIX = path.join(OUT, "fixtures");
/** E2E_QUEUE=1 tests the free-hosting setup: the web server only queues browser work, the runner executes it. */
const QUEUE = process.env.E2E_QUEUE === "1";

const env = {
  ...process.env,
  DATABASE_URL: TEST_DB,
  APP_URL: BASE,
  STORAGE_DIR: path.join(OUT, "storage"),
  CRON_SECRET: "e2e-secret",
  ANTHROPIC_API_KEY: "",
  SMTP_HOST: "",
  NODE_ENV: "production" as const,
  AUTOMATION_MODE: QUEUE ? "queue" : "",
};


/** A tiny mock "external site": a list page, scholarship pages, a news page and a Google-Alerts-style feed. */
const MOCK_PORT = 3199;
const MOCK = `http://localhost:${MOCK_PORT}`;
function startMockSite() {
  const page = (title: string, body: string) => `<!doctype html><html lang="he"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>`;
  const scholarship = (title: string, amount: string) => page(title, `<p>המלגה בסך ${amount} ₪ מיועדת לסטודנטים לתואר ראשון. תנאי זכאות: סטודנט/ית פעיל/ה.</p><p>מועד אחרון להגשה: 31/12/2027</p>`);
  const routes: Record<string, [string, string]> = {
    "/list": ["text/html", page("מלגות הקרן", `<a href="/s1">מלגת קרן הנגב לסטודנטים</a><a href="/s2">מלגת עידוד לימודים</a><a href="/news">טקס חלוקת מלגות</a><a href="/about">אודות</a>`)],
    "/s1": ["text/html", scholarship("מלגת קרן הנגב לסטודנטים", "4,000")],
    "/s2": ["text/html", scholarship("מלגת עידוד לימודים", "2,500")],
    "/news": ["text/html", page("טקס חלוקת מלגות", "<p>השבוע התקיים טקס חלוקת מלגות בהשתתפות הנשיא.</p>")],
    "/s3": ["text/html", scholarship("מלגה מתוך התראות גוגל", "3,000")],
    "/s4": ["text/html", scholarship("מלגה שנמצאה בעזרת Claude", "6,000")],
    "/feed": ["application/atom+xml", `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>מלגה</title><link href="https://www.google.com/url?rct=j&amp;url=${MOCK}/s3&amp;ct=ga"/></entry><entry><title>חדשות</title><link href="${MOCK}/news"/></entry></feed>`],
  };
  const server = createServer((req, res) => {
    const r = routes[req.url ?? ""];
    if (!r) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": `${r[0]}; charset=utf-8` }).end(r[1]);
  });
  server.listen(MOCK_PORT);
  return server;
}

let failures = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  ✔ ${msg}`);
  else {
    failures++;
    console.error(`  ✘ ${msg}`);
  }
}

function sh(cmd: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const p = spawn(cmd, args, { env, stdio: "inherit" });
    p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} → ${c}`))));
  });
}

/** Minimal valid PDF containing a line of text (to exercise PDF text extraction). */
function makePdf(text: string): Buffer {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    null,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const stream = `BT /F1 14 Tf 72 760 Td (${text}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

// Latin words allowed in the Hebrew UI: brand / technical terms and official names.
const ALLOWED_LATIN = new Set(
  ["Claude", "Google", "Grantly", "DD", "MM", "YYYY", "PDF", "AI", "CAPTCHA", "ANTHROPIC_API_KEY", "SMTP", "JSON", "Word", "MB", "KB", "OCR", "STEM", "Example", "Foundation", "Sample", "Global", "Scholarship", "Shift", "Enter", "http", "https", "US", "DEMO"].map((w) => w.toLowerCase()),
);

async function englishLeaks(page: Page): Promise<string[]> {
  const text = await page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone.querySelectorAll(".ltr, .user-content, script, style, [dir=ltr], input, textarea, select option").forEach((e) => e.remove());
    return clone.innerText;
  });
  const words = text
    .replace(/\S+@\S+/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .match(/[A-Za-z][A-Za-z_]+/g) ?? [];
  return [...new Set(words.filter((w) => !ALLOWED_LATIN.has(w.toLowerCase())))];
}

async function auditPage(page: Page, label: string) {
  const leaks = await englishLeaks(page);
  check(leaks.length === 0, `${label}: הממשק בעברית בלבד${leaks.length ? ` (נמצא: ${leaks.join(", ")})` : ""}`);
}

/** Clicks a server-action submit button and waits until the action and the following render finish. */
async function act(page: Page, target: string | ReturnType<Page["locator"]>, timeout = 90_000, before?: () => Promise<void>) {
  const loc = typeof target === "string" ? page.locator(target).first() : target;
  for (let attempt = 0; ; attempt++) {
    await page.waitForLoadState("networkidle");
    if (before) await before();
    const posted = page.waitForResponse((r) => r.request().method() === "POST", { timeout: attempt < 2 ? 8000 : timeout });
    await loc.click();
    try {
      // The first response may arrive quickly while the action keeps running; wait for the full round-trip.
      await posted;
      break;
    } catch (e) {
      if (attempt >= 2) throw e; // a re-render may have reset the form; retry
    }
  }
  await page.waitForLoadState("networkidle", { timeout });
  await page.waitForTimeout(250);
}

/** Ticks the confirmation checkbox(es) of a form and submits it. */
async function confirmAndAct(page: Page, form: ReturnType<Page["locator"]>, checkbox = "input[name=confirm]") {
  await act(page, form.locator("button[type=submit]"), 90_000, async () => {
    await form.locator(checkbox).check();
  });
}

/** In queue mode: runs the background runner (as GitHub Actions would) and reloads the page. */
async function runner(page: Page) {
  if (!QUEUE) return;
  await sh("npx", ["tsx", "scripts/automation.ts", "--queue"]);
  await page.reload();
  await page.waitForLoadState("networkidle");
}

async function flash(page: Page) {
  return (await page.locator("[role=status], [role=alert]").allInnerTexts()).join(" | ");
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(FIX, { recursive: true });
  // Fixtures
  await writeFile(path.join(FIX, "transcript.pdf"), makePdf("Transcript - average 88"));
  await writeFile(path.join(FIX, "student.txt"), "אישור לימודים לשנת תשפ״ז");
  await writeFile(path.join(FIX, "income.txt"), "אישור הכנסות משק בית");

  console.log("• איפוס מסד נתוני הבדיקה");
  const c = new Client({ connectionString: TEST_DB });
  await c.connect();
  await c.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE;");
  await c.end();
  await sh("npx", ["tsx", "scripts/migrate.ts"]);
  await sh("npx", ["tsx", "scripts/seed.ts"]);

  console.log("• הפעלת השרת");
  const server: ChildProcess = spawn("npx", ["next", "start", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let serverLog = "";
  server.stdout?.on("data", (d) => (serverLog += d));
  server.stderr?.on("data", (d) => (serverLog += d));
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }

  const mockSite = startMockSite();
  const browser = await chromium.launch();
  const page = await browser.newPage({ locale: "he-IL", viewport: { width: 1366, height: 900 } });
  page.setDefaultTimeout(30_000);
  try {
    console.log("\n1. הרשמה והתחברות");
    await page.goto(`${BASE}/`);
    check(page.url().includes("/login"), "משתמש לא מחובר מופנה למסך ההתחברות");
    check((await page.getAttribute("html", "dir")) === "rtl" && (await page.getAttribute("html", "lang")) === "he", "המסמך מוגדר RTL ועברית");
    await auditPage(page, "מסך התחברות");
    await page.goto(`${BASE}/register`);
    await page.fill("#name", "נועה ישראלי");
    await page.fill("#email", "noa@example.com");
    await page.fill("#password", "Sisma-Ar0ka!");
    await page.fill("#password2", "Sisma-Ar0ka!");
    await page.click("button[type=submit]");
    await page.waitForURL(/\/profile/);
    check(true, "ההרשמה הצליחה והמשתמש הועבר לפרופיל");

    console.log("\n2. פרופיל אישי (הזנה חד־פעמית)");
    const fill: Record<string, string> = {
      idNumber: "123456782",

      phone: "0501234567",
      address: "הרצל 1",
      city: "באר שבע",
      country: "ישראל",
      citizenship: "ישראלית",
      institution: "אוניברסיטת בן-גוריון",
      fieldOfStudy: "מדעי המחשב",
      academicYear: "2",
      gpa: "88",
      dischargeDate: "01/06/2024",
      householdSize: "4",
      monthlyHouseholdIncome: "11000",
      goals: "להשתלב בפיתוח טכנולוגיות רפואיות ולהמשיך לתואר שני.",
      achievements: "רשימת דיקן בשנה א׳.",
      volunteerExperience: "שנתיים של חונכות נוער בשכונה.",
    };
    for (const [k, v] of Object.entries(fill)) await page.fill(`#${k}`, v);
    // Typing digits only on a phone keyboard: the slashes are added automatically.
    await page.locator("#dateOfBirth").pressSequentially("10032001");
    check((await page.inputValue("#dateOfBirth")) === "10/03/2001", "הקלדת תאריך בספרות בלבד מוסיפה לוכסנים אוטומטית");
    check((await page.locator("#institution-list option").count()) > 10, "מוצגות הצעות למוסד הלימודים");
    await page.selectOption("#degree", "bachelor");
    await page.selectOption("#serviceType", "combat");
    await page.selectOption("#socioeconomicStatus", "low");
    await page.selectOption("#residesInPeriphery", "yes");
    await page.selectOption("#volunteerPreference", "depends");
    await act(page, "text=שמירת הפרופיל");
    check((await flash(page)).includes("הפרופיל נשמר"), "הפרופיל נשמר");
    check((await page.inputValue("#dateOfBirth")) === "10/03/2001", "תאריך מוצג בפורמט DD/MM/YYYY");
    const dbc = new Client({ connectionString: TEST_DB });
    await dbc.connect();
    const enc = (await dbc.query("select encrypted_data, data from profiles")).rows[0];
    check(enc.encrypted_data && !String(enc.encrypted_data).includes("123456782") && !JSON.stringify(enc.data).includes("123456782"), "מספר ת״ז נשמר מוצפן במסד הנתונים");
    await auditPage(page, "פרופיל");

    console.log("\n3. מסמכים");
    for (const [type, file] of [
      ["transcript", "transcript.pdf"],
      ["student_confirmation", "student.txt"],
    ]) {
      await page.goto(`${BASE}/documents`);
      await page.selectOption("#type", type);
      await page.setInputFiles("#file", path.join(FIX, file));
      await act(page, "#upload button[type=submit]");
    }
    check((await page.locator("text=הועלה – ממתין לאימות").count()) === 2, "שני מסמכים הועלו וממתינים לאימות (לא אומתו אוטומטית)");
    check((await page.locator("text=טקסט שחולץ").count()) >= 1, "חולץ טקסט מקובץ PDF");
    const blobs = (await dbc.query("select content from document_contents")).rows.map((r) => r.content as Buffer);
    check(blobs.length === 2 && blobs.every((b) => !b.toString("latin1").includes("%PDF") && !b.toString("utf8").includes("אישור לימודים")), "הקבצים נשמרים מוצפנים במסד הנתונים");
    for (let i = 0; i < 2; i++) {
      await confirmAndAct(page, page.locator("form:has(input[name=decision][value=verify])").first());
    }
    check((await page.locator("text=אומת").count()) >= 2, "המסמכים אומתו על ידי המשתמש");
    await auditPage(page, "מסמכים");

    console.log("\n4. מלגות, סיווג התנדבות וחיפוש דו־לשוני");
    await page.goto(`${BASE}/scholarships`);
    check(await page.locator("#none h2").isVisible(), "מקטע 'מלגות ללא התנדבות' מוצג");
    check(await page.locator("#required h2").isVisible(), "מקטע 'מלגות עם התנדבות' מוצג בנפרד");
    const noneTxt = await page.locator("#none").innerText();
    const reqTxt = await page.locator("#required").innerText();
    const verTxt = await page.locator("#verify").innerText();
    check(noneTxt.includes("מלגת הצטיינות אקדמית") && !noneTxt.includes("מעורבות חברתית"), "מלגה ללא התנדבות לא מעורבבת עם מלגה עם התנדבות");
    check(reqTxt.includes("מעורבות חברתית") && reqTxt.includes("120 שעות"), "מלגה עם התנדבות מציגה שעות נדרשות");
    check(verTxt.includes("מהפריפריה"), "מלגה עם ניסוח לא ברור סווגה 'דורש אימות'");
    check(!noneTxt.includes("לרפואה"), "מלגה שהמועד שלה עבר אינה מוצגת כברירת מחדל");
    await auditPage(page, "מלגות");
    await page.goto(`${BASE}/scholarships?q=discharged+soldiers`);
    check((await page.locator("text=מלגה לחיילים משוחררים").count()) > 0 && (await page.locator("text=מלגת הצטיינות אקדמית").count()) === 0, "חיפוש באנגלית מוצא מלגה בעברית");
    await page.goto(`${BASE}/scholarships?q=הנדסה`);
    check((await page.locator("text=מלגת STEM בינלאומית").count()) > 0, "חיפוש בעברית מוצא מלגה שפורסמה באנגלית");
    await page.goto(`${BASE}/scholarships?minScore=75&volunteer=none`);
    check((await page.locator("text=מלגה לחיילים משוחררים").count()) > 0, "סינון לפי ציון התאמה וקטגוריית התנדבות");

    console.log("\n5. התאמה ואוטומציה — מלגת הצטיינות");
    await page.goto(`${BASE}/scholarships`);
    await page.locator("a", { hasText: "מלגת הצטיינות אקדמית" }).first().click();
    await page.waitForURL(/\/scholarships\/[0-9a-f-]{36}/);
    const exUrl = page.url().split("?")[0];
    check((await page.locator("text=אינו מבטיח קבלת המלגה").count()) > 0, "ציון התאמה מוצג ללא הבטחה");
    check((await page.locator("text=הממוצע שלך (88) עומד בדרישת המינימום (85)").count()) > 0, "הסבר מדוע עומד/ת בתנאי");
    await act(page, "button:has-text('ניתוח טופס ההגשה')");
    if (QUEUE) {
      check((await flash(page)).includes("נכנס לתור"), "ניתוח הטופס נכנס לתור של תהליך הרקע");
      await runner(page);
    }
    check((await page.innerText("main")).includes("ניתן למלא ולהגיש אוטומטית"), "ניתוח הטופס הרשמי זיהה שדות ואפשרות להגשה אוטומטית");
    await page.click("main button:has-text('הגשת בקשה')");
    await page.waitForURL(/\/applications\//);
    const appUrl = page.url().split("?")[0];
    const body = await page.innerText("main");
    check(body.includes("נועה ישראלי") && body.includes("123456782") && body.includes("אוניברסיטת בן-גוריון"), "שדות מולאו אוטומטית מהפרופיל");
    check(body.includes("transcript.pdf"), "מסמך מאומת צורף אוטומטית");
    check(body.includes("טיוטה ממתינה לאישור") && body.includes("[להשלמה"), "נוצרה טיוטה לשאלה הפתוחה עם סימון מידע להשלמה (ללא המצאה)");
    check(body.includes("אני מצהיר/ה שכל הפרטים נכונים"), "הצהרה לא סומנה אוטומטית");
    const essayPromptText = await page.locator("[data-testid=copy-to-claude] textarea").first().inputValue();
    check(essayPromptText.includes("אוניברסיטת בן-גוריון") && !essayPromptText.includes("123456782"), "כפתור 'כתיבה בעזרת Claude' מכין הנחיה מהפרופיל, ללא ת״ז");
    await auditPage(page, "בקשה");
    // Try approving the draft with placeholders — must be refused.
    const essayForm = page.locator("form:has(input[name=fieldKey][value^=f]):has(textarea)").first();
    await act(page, essayForm.locator("button[type=submit]"));
    check((await flash(page)).includes("[להשלמה]"), "לא ניתן לאשר טיוטה עם חלקים חסרים");
    await page.locator("form:has(textarea) textarea").first().fill("אני סטודנטית למדעי המחשב באוניברסיטת בן-גוריון, ומטרתי להשתלב בפיתוח טכנולוגיות רפואיות.");
    await act(page, page.locator("form:has(textarea) button[type=submit]").first());
    // Declaration checkbox
    const declare = page.locator("li.py-3", { hasText: "אני מצהיר/ה שכל הפרטים נכונים" });
    await declare.locator("summary").click();
    await confirmAndAct(page, declare.locator("form"), "input[type=checkbox][name=value]");
    check((await page.innerText("main")).includes("ממתינה לאישורי"), "הבקשה מלאה וממתינה לאישור המשתמש");
    check((await page.locator("text=100%").count()) > 0, "הבקשה הושלמה ב-100%");
    await confirmAndAct(page, page.locator("#submit form"));
    const f5 = await flash(page);
    if (QUEUE) {
      check(f5.includes("נכנסה לתור"), "ההגשה אושרה ונכנסה לתור");
      check((await page.innerText("#submit")).includes("בתור ההגשה"), "מסך הבקשה מציג שההגשה ממתינה בתור");
      await runner(page);
    } else check(f5.includes("הוגשה בהצלחה"), `הגשה אוטומטית לאחר אישור מפורש (${f5.slice(0, 80)})`);
    check((await page.innerText("main")).includes("הבקשה הוגשה אוטומטית לאחר אישורך"), "הבקשה הוגשה באתר המלגה לאחר אישור מפורש");
    const sub = await dbc.query("select payload from demo_submissions where form_slug='sample-excellence'");
    const pl = sub.rows[0]?.payload ?? {};
    check(pl.full_name === "נועה ישראלי" && pl.tz === "123456782" && pl.grades?.fileName && pl.declare === "on", "האתר החיצוני קיבל את הנתונים והקבצים הנכונים");
    check((await page.innerText("main")).includes("DEMO-"), "מספר האסמכתא מהאתר נשמר");
    // Duplicate prevention
    await page.goto(exUrl);
    check((await page.locator("main >> text=מעבר לבקשה").count()) > 0, "במלגה שכבר הוגשה מוצג קישור לבקשה הקיימת במקום כפתור הגשה חדש");
    const dup = await dbc.query("select count(*)::int as n from applications");
    check(dup.rows[0].n === 1, "אין כפילות בבקשות");

    console.log("\n6. אתר עם CAPTCHA — הגשה ידנית מודרכת");
    await page.goto(`${BASE}/scholarships?q=פריפריה`);
    await page.locator("a", { hasText: "מלגה לסטודנטים מהפריפריה" }).first().click();
    await act(page, "button:has-text('ניתוח טופס ההגשה')");
    await runner(page);
    check((await page.innerText("main")).includes("CAPTCHA"), "זוהה CAPTCHA והמערכת אינה עוקפת אותו");
    await page.click("main button:has-text('הגשת בקשה')");
    await page.waitForURL(/\/applications\//);
    check(await page.locator("#manual").isVisible(), "מוצגות הנחיות להגשה ידנית מודרכת עם קישור ישיר");
    check((await page.innerText("main")).includes("תעודת זהות (כולל ספח)"), "זוהה מסמך חסר (ת״ז)");
    const periUrl = page.url();

    console.log("\n7. אישור מראש להגשה אוטומטית — מלגת מעורבות חברתית");
    await page.goto(`${BASE}/scholarships?volunteer=required`);
    await page.locator("a", { hasText: "מלגת מעורבות חברתית בקהילה" }).first().click();
    await act(page, "button:has-text('ניתוח טופס ההגשה')");
    await runner(page);
    await page.click("main button:has-text('הגשת בקשה')");
    await page.waitForURL(/\/applications\//);
    const commUrl = page.url().split("?")[0];
    check((await page.innerText("main")).includes("מסמכי הכנסה"), "זוהה מסמך חסר: מסמכי הכנסה");
    await confirmAndAct(page, page.locator("form:has(input[name=authorize][value=yes])"));
    check((await page.innerText("main")).includes("אישרת הגשה אוטומטית"), "ניתן אישור מפורש להגשה אוטומטית לבקשה זו בלבד");
    check((await page.innerText("main")).includes("חסר מידע"), "הבקשה לא הוגשה כי חסר מידע");

    console.log("\n8. מרכז המידע החסר");
    await page.goto(`${BASE}/missing`);
    const missingTxt = await page.innerText("main");
    check(missingTxt.includes("מסמכי הכנסה") && missingTxt.includes("תעודת זהות"), "מרכז המידע החסר מרכז את כל החוסרים");
    check((missingTxt.match(/אישור לימודים/g) ?? []).length === 0, "מסמך שכבר קיים אינו מתבקש");
    await auditPage(page, "מידע חסר");
    // Upload the income document once → all applications update; then approve the draft → auto-submit.
    await page.goto(`${BASE}/documents?type=income_documents&back=${encodeURIComponent(commUrl.replace(BASE, ""))}`);
    await page.setInputFiles("#file", path.join(FIX, "income.txt"));
    await act(page, "#upload button[type=submit]");
    await confirmAndAct(page, page.locator("form:has(input[name=decision][value=verify])").first());
    const textarea = page.locator("form:has(textarea) textarea").first();
    await textarea.fill("בחרתי להתנדב בקהילה כי במשך שנתיים חנכתי בני נוער בשכונה וראיתי את ההשפעה.");
    await act(page, page.locator("form:has(textarea) button[type=submit]").first());
    let commBody = await page.innerText("main");
    if (!commBody.includes("הבקשה הוגשה")) {
      // The community form also has a declaration checkbox which only the user may tick.
      const d2 = page.locator("li.py-3", { hasText: "אני מצהיר/ה שכל הפרטים נכונים" });
      check(await d2.isVisible(), "הצהרה דורשת סימון אישי של המשתמש לפני הגשה אוטומטית");
      await d2.locator("summary").click();
      await confirmAndAct(page, d2.locator("form"), "input[type=checkbox][name=value]");
      await runner(page);
      commBody = await page.innerText("main");
    }
    check(commBody.includes("הבקשה הוגשה") && commBody.includes("על סמך אישורך המוקדם"), "ההגשה האוטומטית בוצעה רק לאחר שהכול הושלם ואומת");

    console.log("\n9. התראות ומעקב מועדים");
    const cron = await fetch(`${BASE}/api/cron?job=deadlines&secret=e2e-secret`);
    check(cron.ok, "משימת בדיקת המועדים רצה");
    check((await fetch(`${BASE}/api/cron?job=deadlines&secret=wrong`)).status === 401, "משימות מתוזמנות מוגנות בסוד");
    await page.goto(`${BASE}/notifications`);
    const nt = await page.innerText("main");
    check(nt.includes("קריטי") && nt.includes("מלגה מתאימה נסגרת בעוד 5 ימים"), "התראה קריטית על מלגה מתאימה שנסגרת בקרוב");
    check(nt.includes("הבקשה הוגשה בהצלחה"), "התראה על הגשה מוצלחת");
    check(nt.includes("חסר מידע לבקשה"), "התראה על מידע חסר");
    await auditPage(page, "התראות");

    console.log("\n10. לוח בקרה, עוזר אישי ומסכים נוספים");
    await page.goto(`${BASE}/dashboard`);
    const dash = await page.innerText("main");
    check(dash.includes("מלגות ללא התנדבות") && dash.includes("מלגות עם התנדבות") && dash.includes("פוטנציאל מימון"), "לוח הבקרה מציג את כל המדדים");
    check(/₪/.test(dash), "סכומים מוצגים בשקלים");
    await auditPage(page, "לוח בקרה");
    await page.screenshot({ path: path.join(OUT, "dashboard-desktop.png"), fullPage: true });
    await page.goto(`${BASE}/assistant`);
    await page.fill("textarea:not([readonly])", "מה המשימות שלי?");
    await page.click("button:has-text('שליחה')");
    await page.waitForSelector("text=המשימות הפתוחות שלך", { timeout: 20_000 });
    check(true, "העוזר האישי עונה בעברית (מצב בסיסי)");
    check((await page.locator("[data-testid=copy-to-claude]").count()) === 1, "ללא מפתח API: כפתור 'שאלה ל-Claude עם הנתונים שלי' זמין");
    const assistantPromptText = await page.locator("[data-testid=copy-to-claude] textarea").inputValue();
    check(!assistantPromptText.includes("123456782") && !assistantPromptText.includes("0501234567"), "ההנחיה ל-Claude אינה כוללת ת״ז או טלפון");
    await auditPage(page, "עוזר אישי");
    for (const p of ["/applications", "/discovery", "/settings", "/scholarships/new", "/studies"]) {
      await page.goto(`${BASE}${p}`);
      await auditPage(page, p);
    }
    await page.goto(appUrl);
    await auditPage(page, "בקשה שהוגשה");
    await page.screenshot({ path: path.join(OUT, "application-desktop.png"), fullPage: true });

    console.log("\n11. איתור מלגות בחינם: רשימות, פידים וקישורים מ-Claude");
    const addSource = async (kind: string, name: string, url: string) => {
      await page.goto(`${BASE}/discovery`);
      await page.selectOption("#kind", kind);
      await page.fill("#name", name);
      await page.fill("#url", url);
      await act(page, "form:has(#kind) button[type=submit]");
      const card = page.locator("div.p-4", { hasText: name }).first();
      await act(page, card.locator("form:has(input[name=sourceId]) button[type=submit]").first());
    };
    await addSource("page", "רשימת מלגות לבדיקה", `${MOCK}/list`);
    await page.goto(`${BASE}/scholarships?q=` + encodeURIComponent("קרן הנגב"));
    check((await page.locator("text=מלגת קרן הנגב לסטודנטים").count()) > 0, "דף רשימה: כל מלגה מקושרת נוספה בנפרד");
    await page.goto(`${BASE}/scholarships?q=` + encodeURIComponent("טקס"));
    check((await page.locator("main a", { hasText: "טקס חלוקת מלגות" }).count()) === 0, "דף חדשות שרק מזכיר מלגות לא נוסף כמלגה");
    await addSource("feed", "התראות גוגל לבדיקה", `${MOCK}/feed`);
    await page.goto(`${BASE}/scholarships?q=` + encodeURIComponent("התראות גוגל"));
    check((await page.locator("text=מלגה מתוך התראות גוגל").count()) > 0, "פיד התראות: מלגה מהפיד נוספה (כולל פענוח קישור של Google)");
    await page.goto(`${BASE}/scholarships/new`);
    check((await page.locator("[data-testid=copy-to-claude] textarea").inputValue()).includes("חפש/י ברשת מלגות"), "כפתור 'חיפוש מלגות בעזרת Claude' מכין הנחיה");
    await page.fill("#urls", `הנה מה שמצאתי:\n1. ${MOCK}/s4 — מלגה מתאימה.\n2. ${MOCK}/news (חדשות)`);
    await act(page, "form:has(#urls) button[type=submit]");
    const bulk = await flash(page);
    check(bulk.includes("נבדקו 2 קישורים") && bulk.includes("נוספו 1") && bulk.includes("לא תיארו מלגה"), `הדבקת תשובת Claude: הקישורים זוהו ונבדקו (${bulk.slice(0, 90)})`);
    await auditPage(page, "מלגות אחרי הוספה מקישורים");

    console.log("\n12. סימון הגשה ידנית");
    await page.goto(periUrl);
    // "I submitted it myself" must work even where the browser blocks confirm dialogs (installed phone apps).
    const dismiss = (d: import("playwright").Dialog) => void d.dismiss();
    page.on("dialog", dismiss);
    const manualForm = page.locator("#manual form");
    await manualForm.locator("button[type=submit]").click();
    check((await manualForm.innerText()).includes("לחצו שוב לאישור"), "כפתור 'הגשתי ידנית' מבקש אישור בתוך הדף ולא בחלון דפדפן");
    await act(page, manualForm.locator("button[type=submit]"));
    page.off("dialog", dismiss);
    check((await flash(page)).includes("ההגשה הידנית נרשמה"), "סימון הגשה ידנית עובד גם כשחלונות אישור חסומים");
    console.log("\n13. אוטומציה מלאה: פתיחת בקשות, טיוטות ואישור כללי להגשה");
    // A real (non-sample) scholarship that matches the profile and has a simple form.
    await dbc.query(
      `insert into scholarships (name, organization, description, source_url, application_url, deadline, status, criteria, required_documents, form_fields, volunteer_category, classification_reason, success_text, is_sample)
       values ('מלגת בדיקה לאוטומציה', 'קרן בדיקה', 'מלגה לתואר ראשון, ללא התנדבות.', $1, $1, (current_date + 30), 'open', $2::jsonb, $3::jsonb, '[]'::jsonb, 'none', 'ללא התנדבות', 'הבקשה התקבלה', false)`,
      [`${BASE}/demo-forms/sample-excellence?v=auto`, JSON.stringify([{ kind: "degree", values: ["bachelor"], required: true }]), JSON.stringify(["transcript", "student_confirmation"])],
    );
    // A program's waiting list that also matches the profile: not a cash award, so it must not be opened.
    await dbc.query(
      `insert into scholarships (name, organization, description, source_url, application_url, deadline, status, criteria, required_documents, form_fields, volunteer_category, classification_reason, is_sample)
       values ('תוכנית יזמות לבדיקה', 'גוף בדיקה', 'הירשמו לרשימת ההמתנה ונעדכן כשהמחזור הבא של התוכנית ייפתח.', $1, $1, (current_date + 30), 'open', $2::jsonb, '[]'::jsonb, '[]'::jsonb, 'none', 'ללא התנדבות', false)`,
      [`${BASE}/demo-forms/sample-excellence?v=program`, JSON.stringify([{ kind: "degree", values: ["bachelor"], required: true }])],
    );
    await page.goto(`${BASE}/settings#studies`);
    check(!(await page.locator("nav").first().innerText()).includes("ניסויים בתשלום"), "ניסויים בתשלום לא מוצגים בתפריט לפני הפעלה");
    await act(page, page.locator("#studies-form button[type=submit]"));
    check(page.url().includes("/studies") && (await page.innerText("main")).includes("ניסויים בתשלום"), "הפעלת ניסויים בתשלום פותחת את העמוד");
    check((await page.locator("nav").first().innerText()).includes("ניסויים בתשלום"), "ניסויים בתשלום מוצגים בתפריט אחרי הפעלה");
    // Same as the assistant does it: no session cookie, only a short-lived upload code.
    const mailTok = "mlg_up_" + "e2e".repeat(10);
    await dbc.query("insert into upload_tokens(user_id, token_hash, expires_at) select id, encode(digest($1, 'sha256'), 'hex'), now() + interval '5 minutes' from users where email='noa@example.com'", [mailTok]);
    const mailRes = await (await request.newContext()).post(`${BASE}/api/studies/mail`, {
      headers: { authorization: `Bearer ${mailTok}` },
      data: {
        messages: [
          { id: "m1", from: "biu-admin@sona-systems.net", subject: "מידע אישי למערכת הרשמה לניסויים", body: "שם משתמש: noa\nסיסמה: Secret123" },
          { id: "m2", from: "biu-admin@sona-systems.net", subject: "ניסוי חדש זמין", body: "שם הניסוי: זיכרון וקשב\nתשלום: 35 ש\"ח\nhttps://biu.sona-systems.com/exp_info.aspx?experiment_id=42" },
        ],
      },
    });
    const mailJson = await mailRes.json();
    check(mailRes.ok() && mailJson.studies === 1 && mailJson.created === 1, `מייל ממערכת הניסויים נקלט, ומייל פרטי ההתחברות לא (${JSON.stringify(mailJson)})`);
    const leaked = await dbc.query("select count(*)::int as n from paid_studies where description like '%Secret123%' or title like '%Secret123%'");
    check(leaked.rows[0].n === 0, "סיסמה ממייל של מערכת הניסויים לא נשמרת");
    await page.goto(`${BASE}/studies`);
    check((await page.innerText("main")).includes("זיכרון וקשב"), "ניסוי מהמייל מוצג בעמוד ניסויים בתשלום");
    await page.goto(`${BASE}/settings#automation`);
    await auditPage(page, "הגדרות אוטומציה");
    await act(page, page.locator("form:has(input[name=enable][value=yes]) button[type=submit]"));
    check((await flash(page)).includes("נפתחה בקשה"), `הפעלת פתיחת בקשות אוטומטית פותחת בקשה למלגה מתאימה (${(await flash(page)).slice(0, 80)})`);
    const autoApp = await dbc.query("select a.id, a.status from applications a join scholarships s on s.id=a.scholarship_id where s.name='מלגת בדיקה לאוטומציה'");
    check(autoApp.rows.length === 1, "נפתחה בקשה אחת בלבד למלגה המתאימה");
    const sampleOpened = await dbc.query("select count(*)::int as n from applications a join scholarships s on s.id=a.scholarship_id join application_events e on e.application_id=a.id where s.is_sample and e.type='auto_open'");
    check(sampleOpened.rows[0].n === 0, "מלגות לדוגמה אינן נפתחות אוטומטית");
    const programOpened = await dbc.query("select count(*)::int as n from applications a join scholarships s on s.id=a.scholarship_id where s.name='תוכנית יזמות לבדיקה'");
    check(programOpened.rows[0].n === 0, "רשימת המתנה לתוכנית (לא מלגה כספית) אינה נפתחת אוטומטית");
    await runner(page); // form analysis (queued in queue mode)
    await page.goto(`${BASE}/settings#automation`);
    const standingForm = page.locator("form:has(input[name=declaration])");
    await standingForm.locator("input[name=declaration]").check();
    await confirmAndAct(page, standingForm);
    check((await flash(page)).includes("האישור הכללי להגשה נשמר"), "ניתן אישור כללי להגשה");
    // The open question is the only thing left; it is approved from the missing-information page.
    await page.goto(`${BASE}/missing`);
    const draftForm = page.locator("#drafts form", { hasText: "מלגת בדיקה לאוטומציה" }).first();
    check((await draftForm.count()) === 1, "טיוטה לשאלה הפתוחה מוצגת לאישור בעמוד המידע החסר");
    await draftForm.locator("textarea").fill("אני סטודנטית למדעי המחשב באוניברסיטת בן-גוריון, ומטרתי להשתלב בפיתוח טכנולוגיות רפואיות.");
    await act(page, draftForm.locator("button[type=submit]"));
    check((await flash(page)).includes("הטיוטה אושרה") && page.url().includes("/missing"), "אישור הטיוטה מתבצע מעמוד המידע החסר וחוזר אליו");
    await runner(page);
    await page.goto(`${BASE}/applications/${autoApp.rows[0].id}`);
    const autoBody = await page.innerText("main");
    if (!autoBody.includes("על סמך האישור הכללי")) {
      const st = await dbc.query("select status, missing, last_error from applications where id=$1", [autoApp.rows[0].id]);
      const ev = await dbc.query("select type, message from application_events where application_id=$1 order by created_at", [autoApp.rows[0].id]);
      console.log(JSON.stringify(st.rows[0]), ev.rows.map((e) => `${e.type}: ${e.message}`).join("\n"));
    }
    check(autoBody.includes("הבקשה הוגשה") && autoBody.includes("על סמך האישור הכללי שנתת בהגדרות"), "הבקשה הוגשה בלי אישור נפרד, על סמך האישור הכללי");
    check(autoBody.includes("לפי האישור הכללי שלך"), "ההצהרה שהפרטים נכונים סומנה לפי האישור הכללי ומוצגת כך");
    await auditPage(page, "בקשה שהוגשה לפי אישור כללי");
    // Revoking stops it.
    await page.goto(`${BASE}/settings#automation`);
    await act(page, page.locator("form:has(input[name=authorize][value=no]) button[type=submit]"));
    check((await flash(page)).includes("האישור הכללי להגשה בוטל"), "ניתן לבטל את האישור הכללי");

    console.log("\n14. תצוגת טלפון");
    const mobile = await browser.newPage({ ...(await import("playwright")).devices["iPhone 13"], locale: "he-IL" });
    await mobile.context().addCookies(await page.context().cookies());
    await mobile.goto(`${BASE}/dashboard`);
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overflow <= 1, `אין גלילה אופקית בטלפון (${overflow}px)`);
    await mobile.click("summary:has-text('מלגות')");
    check(await mobile.locator("header nav a:has-text('הפרופיל שלי')").isVisible(), "תפריט הניווט נפתח בטלפון");
    await mobile.screenshot({ path: path.join(OUT, "dashboard-mobile.png"), fullPage: true });
    await mobile.goto(`${BASE}/scholarships`);
    await mobile.screenshot({ path: path.join(OUT, "scholarships-mobile.png") });

    await dbc.end();
  } catch (e) {
    failures++;
    console.error("✘ הבדיקה נעצרה:", e);
    await page.screenshot({ path: path.join(OUT, "failure.png"), fullPage: true }).catch(() => undefined);
    console.error(serverLog.slice(-3000));
  } finally {
    await browser.close();
    mockSite.close();
    try {
      process.kill(-server.pid!, "SIGTERM"); // whole process group (npx + next-server)
    } catch {}
  }
  console.log(failures ? `\n✘ ${failures} בדיקות נכשלו` : "\n✔ כל בדיקות הקצה לקצה עברו");
  process.exit(failures ? 1 : 0);
}

main();

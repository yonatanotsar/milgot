import { describe, expect, it } from "vitest";
import { parseFeed, scholarshipLinks, unwrapRedirect } from "@/lib/discovery/fetch";
import { looksLikeScholarshipPage } from "@/lib/discovery/engine";

describe("list pages", () => {
  it("follows links that mention a scholarship and ignores menus and files", () => {
    const html = `
      <a href="/scholarships/a">מלגת הצטיינות לסטודנטים 2027</a>
      <a href="https://fund.example.org/grant-b">Grant for engineering students</a>
      <a href="/about">אודות</a>
      <a href="/files/takanon.pdf">תקנון מלגה</a>
      <a href="/menu">מלגות</a>
      <a href="/scholarships/a#apply">מלגת הצטיינות לסטודנטים 2027</a>`;
    const links = scholarshipLinks(html, "https://uni.example.ac.il/list");
    expect(links.map((l) => l.url)).toEqual(["https://uni.example.ac.il/scholarships/a", "https://fund.example.org/grant-b"]);
  });
});

describe("feeds", () => {
  it("reads Google Alerts Atom entries and unwraps the redirect", () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
      <entry><title type="html">&lt;b&gt;מלגות&lt;/b&gt; לסטודנטים</title>
      <link href="https://www.google.com/url?rct=j&amp;sa=t&amp;url=https://example.org/milga&amp;ct=ga"/></entry>
    </feed>`;
    expect(parseFeed(xml)).toEqual([{ url: "https://example.org/milga", text: "מלגות לסטודנטים" }]);
  });
  it("reads RSS items", () => {
    const xml = `<rss><channel><item><title>Scholarship</title><link>https://a.example/s</link></item></channel></rss>`;
    expect(parseFeed(xml)[0].url).toBe("https://a.example/s");
  });
  it("rejects non-feeds", () => {
    expect(() => parseFeed("<html></html>")).toThrow();
  });
  it("leaves normal links untouched", () => {
    expect(unwrapRedirect("https://example.org/x?url=y")).toBe("https://example.org/x?url=y");
  });
});

describe("rule-based scholarship detection", () => {
  it("accepts a page that describes a scholarship", () => {
    expect(looksLikeScholarshipPage("מלגת הצטיינות", "המלגה בסך 5,000 ₪ מיועדת לסטודנטים. תנאי זכאות: ממוצע 85.")).toBe(true);
  });
  it("rejects a page that only mentions the word", () => {
    expect(looksLikeScholarshipPage("חדשות האוניברסיטה", "השבוע התקיים טקס חלוקת מלגות בהשתתפות הנשיא.")).toBe(false);
  });
});

describe("real-world page quirks", () => {
  it("ignores a link back to the same page with different percent-encoding case", async () => {
    const { scholarshipLinks } = await import("../src/lib/discovery/fetch");
    const base = "https://x.ac.il/%D7%9E%D7%9C%D7%92%D7%95%D7%AA/";
    const html = `<a href="https://x.ac.il/%d7%9e%d7%9c%d7%92%d7%95%d7%aa">מלגות חיצוניות</a><a href="/groups/women">מלגות לנשים</a><a href="/s/1">מלגת קרן א</a>`;
    expect(scholarshipLinks(html, base).map((l) => l.url)).toEqual(["https://x.ac.il/s/1"]);
  });
  it("takes the first deadline, including two-digit years", async () => {
    const { heuristicExtract } = await import("../src/lib/discovery/heuristic");
    const r = heuristicExtract("מלגת ארמון", "הגשה מקוונת עד 15.12.26 בשעה 14:00. מלגה קשורה: פתוחה עד 31.12.2026");
    expect(r.deadline).toBe("2026-12-15");
  });
});

describe("aggregator scholarship pages", () => {
  const page =
    "מלגת מנהלת הדיור · אגודת הסטודנטים · Grantly דלג לתוכן תיאור מלגת סיוע בשכר דירה. 4,240 ₪, או 6,360 ₪ במסלול עם 50 שעות מעורבות חברתית. התחייבות: במסלול המורחב: 50 שעות מעורבות חברתית עד 30.6.2027 תנאי סף מוסד: אוניברסיטת תל אביב, זכאות לסטודנטים. פרטים סגירה 18/12/2026 מסמכים נדרשים אישור לימודים. " +
    "x".repeat(200) +
    " מלגות דומות מלגת חונכות · פתוחה עד 31.12.2026 חובת התנדבות 120 שעות";
  it("reads only the scholarship itself, its organisation and the closing date", async () => {
    const { fromHeuristic } = await import("../src/lib/discovery/engine");
    const r = fromHeuristic("https://grantly.co.il/scholarship/1", "מלגת מנהלת הדיור", page, null);
    expect(r.organization).toBe("אגודת הסטודנטים");
    expect(r.deadline).toBe("2026-12-18");
    expect(r.volunteerCategory).toBe("none"); // basic track has no volunteering
    expect(r.volunteerFlexible).toBe(true);
    expect(r.volunteerHours).toBe(50);
  });
  it("still marks a real obligation as required", async () => {
    const { classifyVolunteering } = await import("../src/lib/scholarships/classify");
    expect(classifyVolunteering("המלגה מותנית ב-120 שעות התנדבות בקהילה").category).toBe("required");
  });
});

describe("conditions and official link from structured pages", () => {
  it("reads listed conditions and the link to the official page (real Grantly page)", async () => {
    const fs = await import("node:fs");
    const { criteriaFromHtml, officialLink } = await import("../src/lib/discovery/heuristic");
    const html = fs.readFileSync(new URL("./fixtures/grantly-ajli.html", import.meta.url), "utf8");
    const c = criteriaFromHtml(html);
    expect(c.map((x) => x.kind)).toEqual(["degree", "citizenship", "text"]);
    expect(officialLink(html, "https://grantly.co.il/scholarship/4c66f338241a2ff1")).toMatch(/^https:\/\/docs\.google\.com\/forms\//);
  });
  it("turns common conditions into checkable criteria", async () => {
    const { conditionToCriterion } = await import("../src/lib/discovery/heuristic");
    expect(conditionToCriterion("מוסד: אוניברסיטת תל אביב, הטכניון")).toMatchObject({ kind: "institution", values: ["אוניברסיטת תל אביב", "הטכניון"] });
    expect(conditionToCriterion("גיל: עד 31")).toMatchObject({ kind: "max_age", value: 31 });
    expect(conditionToCriterion("תחום: הנדסה, אמנות")).toMatchObject({ kind: "field_of_study", values: ["הנדסה", "אמנות"] });
    expect(conditionToCriterion("גרים בשכירות")).toMatchObject({ kind: "text" });
  });
  it("an Israeli student is not eligible for a US-citizens scholarship", async () => {
    const { conditionToCriterion } = await import("../src/lib/discovery/heuristic");
    const { evaluateEligibility } = await import("../src/lib/scholarships/eligibility");
    const r = evaluateEligibility([conditionToCriterion('אזרחי ארה"ב')], { citizenship: "ישראלית" });
    expect(r.hasBlockingUnmet).toBe(true);
    const dual = evaluateEligibility([conditionToCriterion('אזרחי ארה"ב')], { citizenship: "ישראלית ואמריקאית" });
    expect(dual.hasBlockingUnmet).toBe(false);
  });
});

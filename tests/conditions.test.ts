import { describe, expect, it } from "vitest";
import { textConditionVerdict as v } from "@/lib/scholarships/conditions";
import { evaluateEligibility } from "@/lib/scholarships/eligibility";
import { conditionToCriterion } from "@/lib/discovery/heuristic";

// A profile like the app's real user: first-year electrical engineering at Bar-Ilan, combat veteran.
const me = {
  gender: "male",
  city: "פתח תקווה",
  country: "ישראל",
  citizenship: "ישראלי",
  institution: "אוניברסיטת בר-אילן",
  degree: "bachelor",
  fieldOfStudy: "הנדסת חשמל",
  academicYear: "1",
  bagrutAverage: "108",
  psychometricScore: "660",
  serviceType: "combat",
  dischargeDate: "2024-01-31",
  reserveDaysLastYear: "0",
  firstGeneration: "no",
  residesInPeriphery: "no",
  volunteerPreference: "depends",
  dateOfBirth: "2002-05-01",
};
const answered = { ...me, ethiopianOrigin: "no", harediBackground: "no", minorityCommunity: "no", newImmigrant: "no", loneSoldier: "no", disability: "no", idfDisabled: "no", bereavedFamily: "no", singleParent: "no", october7Affected: "no", competitiveAthlete: "no", livesInRegionalCouncil: "no", activeReservist: "no" };

describe("written conditions checked against the profile", () => {
  it("stays open when the profile does not answer the question", () => {
    expect(v("יוצאי אתיופיה", me)).toBeNull();
    expect(v("הוא או אחד מהוריו נולד באתיופיה", me)).toBeNull();
  });
  it("rules a scholarship out from an explicit 'no'", () => {
    expect(v("יוצאי אתיופיה", answered)).toBe(false);
    expect(v("הוא או אחד מהוריו נולד באתיופיה", answered)).toBe(false);
    expect(v("ערבים, דרוזים, יוצאי אתיופיה, בוגרי חינוך חרדי, פריפריה או דור ראשון לאקדמיה", answered)).toBe(false);
    expect(v("מיועדת ל: משרת מילואים", me)).toBe(false);
    expect(v("לפחות 21 ימי שמ\"פ בשנת הלימודים", me)).toBe(false);
    expect(v("מיועדת לנשים", me)).toBe(false);
    expect(v("עיר מגורים: חולון", me)).toBe(false);
    expect(v("תושבי חיפה רבתי (כולל הקריות, טירת הכרמל, טבעון ונשר)", me)).toBe(false);
    expect(v("תושבי המועצה האזורית מגידו", answered)).toBe(false);
    expect(v("לימודים במכללה האקדמית הרצוג", me)).toBe(false);
    expect(v("לימודי תואר שני בסין", me)).toBe(false);
    expect(v("לימודי הוראה", me)).toBe(false);
    expect(v("שנת לימודים: 2, 3, 4", me)).toBe(false);
  });
  it("counts a condition as met only from facts in the profile", () => {
    expect(v("מיועדת ל: חייל משוחרר, לוחם משוחרר, חייל בודד", me)).toBe(true);
    expect(v("שירות קרבי או תומך לחימה", me)).toBe(true);
    expect(v("שירות צבאי או לאומי, פטור רפואי או עתודה אקדמית", me)).toBe(true);
    expect(v("לומדים במוסד אקדמי מחקרי (אוניברסיטה)", me)).toBe(true);
    expect(v("מדעים, טכנולוגיה, הנדסה או מתמטיקה (לא רפואה)", me)).toBe(true);
    expect(v("פתוחה לכל הסטודנטים", me)).toBe(true);
    expect(v("עיר מגורים: פתח תקווה", me)).toBe(true);
    expect(v("שנת לימודים: 1", me)).toBe(true);
    expect(v("גיל: 18 עד 35", me)).toBe(true);
  });
  it("leaves extra requirements for the user to confirm", () => {
    expect(v("לוחמי שייטת 13 עם 60 חודשי שירות לפחות וסיכת לוחם", me)).toBeNull();
    expect(v("לוחם עם שחרור בכבוד-זהב", me)).toBeNull();
    expect(v("לפי מצב סוציו-אקונומי", me)).toBeNull();
    expect(v("ילדי נכי צה\"ל עם 20% נכות ומעלה", answered)).toBeNull();
    expect(v("חבר הסתדרות המשלם דמי חבר", me)).toBeNull();
    expect(v("קשר חזק לקהילה היהודית בארה\"ב", me)).toBeNull();
    expect(v("בתואר ראשון: משנה ב' או משנת בחירת ההתמחות", me)).toBeNull();
    expect(v("לימודים באוניברסיטה בגרמניה", me)).toBe(false);
    expect(v("סמסטר לימודים באוניברסיטה בסלובקיה", me)).toBe(false);
  });
  it("a scholarship for Ethiopian-born applicants is out once the questionnaire says no", () => {
    const criteria = [conditionToCriterion("רמת לימודים: תואר ראשון, תואר שני"), conditionToCriterion("הוא או אחד מהוריו נולד באתיופיה")];
    expect(evaluateEligibility(criteria, me).hasBlockingUnmet).toBe(false);
    expect(evaluateEligibility(criteria, answered).hasBlockingUnmet).toBe(true);
  });
  it("Grantly structured lines become checkable criteria", () => {
    expect(conditionToCriterion("עיר מגורים: חולון, בת ים")).toMatchObject({ kind: "residence_city", values: ["חולון", "בת ים"] });
    expect(conditionToCriterion("שנת לימודים: 2, 3")).toMatchObject({ kind: "academic_year", values: [2, 3] });
    expect(conditionToCriterion("ממוצע מינימלי: 85")).toMatchObject({ kind: "min_gpa", value: 85 });
  });
});

describe("relatives and pre-army conditions", () => {
  it("are read from the questionnaire and service type", () => {
    expect(v("בני משפחה של חטופים ששבו", answered)).toBe(false);
    expect(v('אח או אחות של חלל צה"ל או של נפגע פעולת איבה שנספה', answered)).toBe(false);
    expect(v('מועמדים לפני גיוס לצה"ל (רישום בכיתה י"ב)', me)).toBe(false);
    expect(v('ילדי נכי צה"ל עם 20% נכות ומעלה', answered)).toBeNull();
  });
});

describe("opening applications by itself", () => {
  it("only when every required condition is met", async () => {
    const { worthOpening } = await import("@/lib/applications/auto-open");
    const met = { criterion: { kind: "degree", values: ["bachelor"], required: true }, outcome: "met" } as never;
    const verify = { criterion: { kind: "text", text: "בני משפחה של חטופים ששבו", required: true }, outcome: "verify" } as never;
    expect(worthOpening([met])).toBe(true);
    expect(worthOpening([met, verify])).toBe(false);
    expect(worthOpening([])).toBe(false);
  });
});

import { mapLabelToProfileKey } from "../src/lib/automation/field-map";
describe("form label mapping", () => {
  it("maps short and level labels", () => {
    expect(mapLabelToProfileKey("שם")).toBe("fullName");
    expect(mapLabelToProfileKey("תוכנית לימודים")).toBe("fieldOfStudy");
    expect(mapLabelToProfileKey("שלב נוכחי")).toBe("degree");
    expect(mapLabelToProfileKey("שם המוסד")).not.toBe("fullName");
    expect(mapLabelToProfileKey("שם פרטי")).toBe("firstName");
    expect(mapLabelToProfileKey("שם משפחה")).toBe("lastName");
    expect(mapLabelToProfileKey("שם ושם משפחה")).toBe("fullName");
    expect(mapLabelToProfileKey("מה הסניף הקרוב אליך?")).toBeUndefined();
    expect(mapLabelToProfileKey("מספר סניף")).toBe("bankBranch");
  });
});

import { isAggregatorUrl } from "../src/lib/automation/browser";
describe("aggregator links", () => {
  it("are never treated as application forms", () => {
    expect(isAggregatorUrl("https://grantly.co.il/scholarship/abc")).toBe(true);
    expect(isAggregatorUrl("https://www.study.co.il/x")).toBe(true);
    expect(isAggregatorUrl("https://thesandbox.online/he/build")).toBe(false);
  });
});

import { parseFeed } from "../src/lib/discovery/fetch";
describe("sitemap sources", () => {
  it("reads every <loc> of a sitemap", () => {
    const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://grantly.co.il/</loc></url><url><loc>https://grantly.co.il/scholarship/abc</loc></url></urlset>`;
    expect(parseFeed(xml).map((l) => l.url)).toEqual(["https://grantly.co.il/", "https://grantly.co.il/scholarship/abc"]);
  });
});

describe("more spelled-out conditions", () => {
  const base = { academicYear: "1", fieldOfStudy: "הנדסת חשמל", dischargeDate: "2024-03-01" } as Record<string, string>;
  it("academic year in words", () => {
    expect(v("שנה שלישית ואילך ללימודים האקדמיים", base)).toBe(false);
    expect(v("שנה ראשונה", base)).toBe(true);
  });
  it("time since discharge", () => {
    expect(v("עד שלוש שנים מהשחרור משירות סדיר", base)).toBe(true);
    expect(v("עד שנה מהשחרור", base)).toBe(false);
    expect(v("עד 5 שנים מתום השירות הסדיר, או עד 10 שנים למשרתי מילואים פעילים", base)).toBe(true);
    expect(v("עד שלוש שנים מהשחרור", { academicYear: "1" })).toBeNull();
  });
  it("a list of fields of study", () => {
    expect(v("תחום לימודים מרשימת הקרן: הנדסה, מחשבים, מתמטיקה, כלכלה, ניהול או משפטים", base)).toBe(true);
    expect(v("תחום לימודים: רפואה, סיעוד או חינוך", base)).toBe(false);
  });
});

import { settleVolunteering } from "../src/lib/applications/auto-open";
describe("volunteering commitment", () => {
  const res = [{ criterion: { kind: "text", text: "כוללת התחייבות להתנדבות", required: true }, outcome: "verify" }] as never[];
  it("is met when the known hours fit the user's limit", () => {
    const p = { volunteerPreference: "depends", maxVolunteerHours: "120" };
    expect((settleVolunteering(res, { volunteerCategory: "required", volunteerHours: 100 }, p)[0] as { outcome: string }).outcome).toBe("met");
    expect((settleVolunteering(res, { volunteerCategory: "required", volunteerHours: 140 }, p)[0] as { outcome: string }).outcome).toBe("verify");
    expect((settleVolunteering(res, { volunteerCategory: "needs_verification", volunteerHours: null }, p)[0] as { outcome: string }).outcome).toBe("verify");
  });
});

describe("final-letter forms", () => {
  it("reads לוחם and תומך", () => {
    expect(v("מיועדת ל: לוחם משוחרר", { serviceType: "combat" })).toBe(true);
    expect(v("מיועדת ל: לוחם משוחרר", { serviceType: "regular" })).toBe(false);
    expect(v("תומך לחימה", { serviceType: "combat_support" })).toBe(true);
  });
});

import { commitmentHours } from "../src/lib/applications/compute";
import { openingBlocker } from "../src/lib/applications/auto-open";
describe("opening guards", () => {
  it("reads total commitment hours", () => {
    expect(commitmentHours("התחייבות: חונכות של 3 שעות שבועיות (100 שעות במלגה של 7,000 ₪) סכום")).toBe(100);
    expect(commitmentHours("התחייבות: 300 שעות, כ-30 שעות בשבוע: ניהול צוות")).toBe(300);
    expect(commitmentHours("התחייבות: 4 שעות בשבוע")).toBe(120);
    expect(commitmentHours("אין התחייבות כתובה")).toBeNull();
  });
  it("holds back closed registration and other towns' scholarships", () => {
    expect(openingBlocker({ name: "מלגת קרן", description: "בשנה\"ל תשפ\"ז אין הרשמה למלגאים חדשים." }, { city: "פתח תקווה" })).not.toBeNull();
    expect(openingBlocker({ name: "מלגות לימודים של המועצה המקומית קריית עקרון" }, { city: "פתח תקווה" })).not.toBeNull();
    expect(openingBlocker({ name: "מלגת ראש העיר", description: "מלגת ראש העיר של עיריית נהריה" }, { city: "פתח תקווה" })).not.toBeNull();
    expect(openingBlocker({ name: "מלגת סטודנטים", description: "מטעם עיריית פתח תקווה" }, { city: "פתח תקווה" })).toBeNull();
    expect(openingBlocker({ name: "מלגות לסטודנטים מתנדבים בחקלאות", description: "התנדבו בשנת תשפ\"ד" }, { city: "פתח תקווה" })).not.toBeNull();
    expect(openingBlocker({ name: "מלגת פר\"ח", description: "חונכות ילדים" }, { city: "פתח תקווה" })).toBeNull();
  });
});

describe("military unit", () => {
  const egoz = { militaryUnit: "אגוז", serviceType: "combat" };
  it("matches the user's unit and its brigade, rules out others", () => {
    expect(v("בוגרי יחידת שלדג", egoz)).toBe(false);
    expect(v("בוגרי סיירת גולני (סיירת, עורב או פלחה\"ן)", egoz)).toBe(false);
    expect(v("לוחמי שייטת 13 עם 60 חודשי שירות לפחות וסיכת לוחם", egoz)).toBe(false);
    expect(v("בוגרי יחידת אגוז", egoz)).toBe(true);
    expect(v("בוגרי יחידת אגוז חברי העמותה", egoz)).toBeNull();
    expect(v("לוחמי חטיבת הקומנדו", egoz)).toBe(true);
    expect(v("בוגרי יחידת מגלן", {})).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { monetaryVerdict } from "@/lib/scholarships/monetary";

const v = (name: string, description = "", extra: Record<string, unknown> = {}) => monetaryVerdict({ name, description, ...extra }).verdict;

describe("cash award check", () => {
  it("rejects a program waiting list", () => {
    expect(v("BUILD: תוכנית יזמות ביטחונית לסטודנטים", "הירשמו ונעדכן אתכם כשמחזור BUILD הבא ייפתח.")).toBe("not_money");
    expect(v("סדנת כתיבה לסטודנטים", "")).toBe("not_money");
    expect(v("מלגות סיוע כלכלי של האו\"פ", "ניתן גם לקורס בודד")).toBe("money");
  });
  it("accepts awards with an amount or funding", () => {
    expect(v("קרן מלגות ע\"ש בתיה עמיר", "חמש מלגות בשנה של 3,000 ₪")).toBe("money");
    expect(v("מימון לימודי השכלה גבוהה", "מימון שכר לימוד לתואר ראשון")).toBe("money");
    expect(v("קרן נדב באלוה", "", { amountMax: 5000 })).toBe("money");
    expect(v("תוכנית ליווי", "כולל מלגה של 10,000 ש\"ח")).toBe("money");
  });
  it("accepts a named scholarship whose amount was not published", () => {
    expect(v("מלגת קרן קזז-דלאל לסטודנטים", "כל מי שבקשתו מאושרת מקבל את אותו סכום.")).toBe("money");
  });
  it("ignores amounts of related listings appended by aggregators", () => {
    expect(v("תוכנית יזמות", "רשימת המתנה. מלגות דומות: מלגה של 5,000 ₪")).toBe("not_money");
  });
  it("is unsure when nothing points either way", () => {
    expect(v("קרן נדב באלוה", "למשרתים בשירות קרבי")).toBe("unknown");
    expect(v("קרן נדב באלוה", "מלגות של קרן נדב באלוה, דרך מדור המלגות")).toBe("money");
  });
});

import { describe, expect, it } from "vitest";
import { classifyVolunteering, quoteAppearsIn } from "@/lib/scholarships/classify";

describe("volunteering classification", () => {
  it("explicit no-volunteering → none", () => {
    expect(classifyVolunteering("המלגה ניתנת על בסיס הישגים, ללא חובת התנדבות.").category).toBe("none");
    expect(classifyVolunteering("No volunteering is required for this award.").category).toBe("none");
  });
  it("\"בלי שעות התנדבות\" → none", () => {
    expect(classifyVolunteering("מלגה ללוחמים משוחררים. בלי שעות התנדבות.").category).toBe("none");
    expect(classifyVolunteering("כ-15,000 זוכים בשנה, בלי חובת התנדבות.").category).toBe("none");
  });
  it("volunteer hours → required, with hours extracted", () => {
    const r = classifyVolunteering("המלגה מותנית ב-120 שעות התנדבות בשנה");
    expect(r.category).toBe("required");
    expect(r.hours).toBe(120);
    const e = classifyVolunteering("Recipients must complete 80 community service hours.");
    expect(e.category).toBe("required");
    expect(e.hours).toBe(80);
  });
  it("mentoring / tutoring count as required activity", () => {
    expect(classifyVolunteering("הסטודנטים יחנכו תלמידים — חונכות שבועית").category).toBe("required");
  });
  it("silence → needs_verification (never guess)", () => {
    expect(classifyVolunteering("מלגה לסטודנטים מצטיינים בסך 5,000 ₪").category).toBe("needs_verification");
  });
  it("contradiction → needs_verification", () => {
    expect(classifyVolunteering("ללא חובת התנדבות. המלגה מותנית ב-40 שעות התנדבות.").category).toBe("needs_verification");
  });
  it("quote verification normalises whitespace and quotes", () => {
    expect(quoteAppearsIn("ללא  חובת התנדבות", "המלגה ניתנת ללא חובת\nהתנדבות כלל")).toBe(true);
    expect(quoteAppearsIn("שעות התנדבות רבות", "ללא חובת התנדבות")).toBe(false);
  });
});

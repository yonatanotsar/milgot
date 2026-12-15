import { describe, expect, it } from "vitest";
import { matchesQuery } from "@/lib/scholarships/views";
import type { Scholarship } from "@/lib/db/schema";

const s = {
  name: "מלגה לחיילים משוחררים מערך הלחימה",
  nameOriginal: null,
  organization: "קרן",
  description: "מלגה ללוחמים",
  descriptionOriginal: null,
  fieldsOfStudy: ["engineering"],
  institutions: [],
  volunteerType: null,
  amountText: null,
} as unknown as Scholarship;

describe("bilingual search", () => {
  it("finds Hebrew content with English queries and vice versa", () => {
    expect(matchesQuery(s, "discharged soldiers")).toBe(true);
    expect(matchesQuery(s, "veterans")).toBe(true);
    expect(matchesQuery(s, "הנדסה")).toBe(true);
    expect(matchesQuery(s, "רפואה")).toBe(false);
  });
});

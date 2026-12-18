import { describe, expect, it } from "vitest";
import { evaluateEligibility, priorityScore } from "@/lib/scholarships/eligibility";
import { termsMatch } from "@/lib/scholarships/synonyms";
import type { Criterion } from "@/lib/types";

const profile = {
  fieldOfStudy: "מדעי המחשב",
  institution: "הטכניון",
  degree: "bachelor",
  academicYear: "2",
  gpa: "88",
  serviceType: "combat",
  dischargeDate: "2024-06-01",
  citizenship: "ישראלית",
  dateOfBirth: "2001-03-10",
  socioeconomicStatus: "low",
  monthlyHouseholdIncome: "12000",
  householdSize: "4",
};

describe("bilingual matching", () => {
  it("matches Hebrew and English synonyms", () => {
    expect(termsMatch("computer science", "מדעי המחשב")).toBe(true);
    expect(termsMatch("Technion", "הטכניון")).toBe(true);
    expect(termsMatch("הנדסה", "הנדסת חשמל")).toBe(true);
    expect(termsMatch("מדעי הטבע", "פיזיקה")).toBe(true);
    expect(termsMatch("הנדסה", "רפואה")).toBe(false);
    expect(termsMatch("מדעי הטבע", "הנדסת חשמל")).toBe(false);
    expect(termsMatch("רפואה", "מדעי המחשב")).toBe(false);
  });
});

describe("eligibility engine", () => {
  const now = new Date("2026-12-15");
  it("all met → high score, never claims a guarantee", () => {
    const c: Criterion[] = [
      { kind: "min_gpa", value: 85 },
      { kind: "field_of_study", values: ["computer science"] },
      { kind: "military_service", values: ["combat"] },
      { kind: "discharged_within_years", value: 3 },
      { kind: "max_income_per_capita", value: 3500 },
    ];
    const r = evaluateEligibility(c, profile, now);
    expect(r.score).toBe(100);
    expect(r.hasBlockingUnmet).toBe(false);
    expect(r.summaryHe).toContain("אין בכך הבטחה");
  });
  it("required unmet caps the score", () => {
    const r = evaluateEligibility([{ kind: "min_gpa", value: 95 }, { kind: "degree", values: ["bachelor"] }], profile, now);
    expect(r.hasBlockingUnmet).toBe(true);
    expect(r.score).toBeLessThanOrEqual(20);
  });
  it("missing profile data → unknown, not unmet", () => {
    const r = evaluateEligibility([{ kind: "periphery" }], profile, now);
    expect(r.results[0].outcome).toBe("unknown");
    expect(r.hasBlockingUnmet).toBe(false);
  });
  it("free-text criteria need verification", () => {
    const r = evaluateEligibility([{ kind: "text", text: "ראיון אישי" }], profile, now);
    expect(r.results[0].outcome).toBe("verify");
  });
  it("no criteria → neutral 50 with verification note", () => {
    expect(evaluateEligibility([], profile, now).score).toBe(50);
  });
  it("priority prefers eligible, urgent, no-volunteering", () => {
    const today = new Date().toISOString().slice(0, 10);
    const a = priorityScore({ eligibility: 90, amount: 10000, deadline: today, difficulty: "easy", volunteerCategory: "none" });
    const b = priorityScore({ eligibility: 90, amount: 10000, deadline: today, difficulty: "easy", volunteerCategory: "required" });
    const c = priorityScore({ eligibility: 30, amount: 10000, deadline: today, difficulty: "easy", volunteerCategory: "none" });
    expect(a).toBeGreaterThan(b);
    expect(a).toBeGreaterThan(c);
    expect(priorityScore({ eligibility: 90, amount: 1, deadline: "2000-01-01", difficulty: "easy", volunteerCategory: "none" })).toBe(0);
  });
});

describe("first-year students without an academic GPA", () => {
  it("marks a GPA requirement for verification instead of failing or blocking", () => {
    const first = { ...profile, academicYear: "1", gpa: "", bagrutAverage: "105" };
    const r = evaluateEligibility([{ kind: "min_gpa", value: 85 }], first, new Date("2026-12-15"));
    expect(r.results[0].outcome).toBe("verify");
    expect(r.results[0].explanationHe).toContain("בגרות 105");
    expect(r.hasBlockingUnmet).toBe(false);
  });
  it("matches institution short names to full official names", () => {
    expect(termsMatch("אוניברסיטת בן-גוריון", "אוניברסיטת בן-גוריון בנגב")).toBe(true);
    expect(termsMatch("טכניון", "הטכניון – מכון טכנולוגי לישראל")).toBe(true);
    expect(termsMatch("ספיר", "המכללה האקדמית ספיר")).toBe(true);
  });
});

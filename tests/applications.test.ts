import { describe, expect, it } from "vitest";
import { aggregateMissing, canSubmit, computeApplication, nextStatus, type ScholarshipLite } from "@/lib/applications/compute";

const s: ScholarshipLite = {
  id: "s1",
  name: "מלגה",
  deadline: "2099-01-01",
  automationSupport: "auto",
  requiredDocuments: ["transcript"],
  formFields: [
    { key: "name", labelHe: "שם מלא", type: "text", required: true, profileKey: "fullName" },
    { key: "phone", labelHe: "טלפון", type: "tel", required: true, profileKey: "phone" },
    { key: "essay", labelHe: "חיבור", type: "essay", required: true },
  ],
};

describe("autofill & missing detection", () => {
  it("fills from profile, never invents missing values", () => {
    const r = computeApplication("a1", s, { fullName: "דנה כהן" }, [], {});
    expect(r.answers.name.value).toBe("דנה כהן");
    expect(r.answers.phone).toBeUndefined();
    expect(r.missing.map((m) => m.key)).toEqual(expect.arrayContaining(["profile:phone", "doc:transcript", "answer:a1:essay"]));
    expect(r.essaysNeedingDraft).toHaveLength(1);
    expect(r.completion).toBe(25);
  });
  it("unverified documents are not treated as verified", () => {
    const r = computeApplication("a1", s, { fullName: "x", phone: "050" }, [{ id: "d1", type: "transcript", status: "uploaded", fileName: "t.pdf" }], {});
    expect(r.answers.doc_transcript.verified).toBe(false);
    expect(r.missing.some((m) => m.kind === "document_unverified")).toBe(true);
  });
  it("drafts require approval", () => {
    const prev = { essay: { value: "טקסט", source: "draft" as const, verified: false, approved: false, updatedAt: "" } };
    const r = computeApplication("a1", s, { fullName: "x", phone: "050" }, [{ id: "d1", type: "transcript", status: "verified", fileName: "t.pdf" }], prev);
    expect(r.missing).toEqual([expect.objectContaining({ kind: "draft_approval" })]);
    expect(nextStatus("missing_info", { missing: r.missing, eligibilityScore: 80, blocking: false, deadline: s.deadline })).toBe("ready_for_review");
  });
  it("same document across applications is requested once", () => {
    const m = [{ kind: "document" as const, key: "doc:transcript", labelHe: "גיליון ציונים" }];
    const agg = aggregateMissing([
      { id: "a1", scholarshipName: "א", missing: m },
      { id: "a2", scholarshipName: "ב", missing: m },
    ]);
    expect(agg).toHaveLength(1);
    expect(agg[0].applications).toHaveLength(2);
  });
});

describe("submission guard", () => {
  const complete = computeApplication(
    "a1",
    s,
    { fullName: "x", phone: "050" },
    [{ id: "d1", type: "transcript", status: "verified", fileName: "t.pdf" }],
    { essay: { value: "טקסט", source: "draft", verified: true, approved: true, updatedAt: "" } },
  );
  const app = { status: "awaiting_approval", missing: complete.missing, answers: complete.answers, autoSubmitAuthorized: false };
  it("complete + user click → allowed", () => {
    expect(canSubmit(app, s, "user_click").ok).toBe(true);
  });
  it("auto submit requires explicit authorisation", () => {
    expect(canSubmit(app, s, "auto").ok).toBe(false);
    expect(canSubmit({ ...app, autoSubmitAuthorized: true }, s, "auto").ok).toBe(true);
  });
  it("auto submit refused when site does not support automation", () => {
    expect(canSubmit({ ...app, autoSubmitAuthorized: true }, { ...s, automationSupport: "manual" }, "auto").ok).toBe(false);
  });
  it("no double submission, no submission after deadline", () => {
    expect(canSubmit({ ...app, status: "submitted" }, s, "user_click").ok).toBe(false);
    expect(canSubmit(app, { ...s, deadline: "2000-01-01" }, "user_click").ok).toBe(false);
  });
  it("incomplete applications are blocked", () => {
    const partial = computeApplication("a1", s, { fullName: "x" }, [], {});
    expect(canSubmit({ ...app, missing: partial.missing, answers: partial.answers }, s, "user_click").ok).toBe(false);
  });
});

describe("first-year students without grades", () => {
  const bagrut = { id: "b1", type: "bagrut_certificate", status: "verified", fileName: "bagrut.pdf" };
  it("attach the bagrut certificate instead of a transcript, and say so", () => {
    const r = computeApplication("a1", s, { fullName: "x", phone: "050", academicYear: "1" }, [bagrut], {});
    expect(r.answers.doc_transcript.documentId).toBe("b1");
    expect(r.answers.doc_transcript.value).toContain("במקום גיליון ציונים");
    expect(r.missing.some((m) => m.key === "doc:transcript")).toBe(false);
  });
  it("tell what to upload when nothing is there yet", () => {
    const r = computeApplication("a1", s, { fullName: "x", phone: "050", academicYear: "1" }, [], {});
    expect(r.missing.find((m) => m.key === "doc:transcript")?.labelHe).toContain("תעודת בגרות");
  });
  it("do not substitute for students who already have grades", () => {
    const r = computeApplication("a1", s, { fullName: "x", phone: "050", academicYear: "2", gpa: "85" }, [bagrut], {});
    expect(r.answers.doc_transcript).toBeUndefined();
    expect(r.missing.some((m) => m.key === "doc:transcript")).toBe(true);
  });
});

describe("conditions the app cannot check", () => {
  it("must be confirmed by the user, and again if they change", async () => {
    const { eligibilityCheckItem } = await import("../src/lib/applications/compute");
    const res = [{ criterion: { kind: "text", text: "קשר חזק לקהילה" }, outcome: "verify", explanationHe: "" }];
    const first = eligibilityCheckItem("a1", res, null);
    expect(first.item?.kind).toBe("eligibility_check");
    expect(eligibilityCheckItem("a1", res, first.hash).item).toBeNull();
    const changed = [{ criterion: { kind: "text", text: "מגורים בנגב" }, outcome: "verify", explanationHe: "" }];
    expect(eligibilityCheckItem("a1", changed, first.hash).item).not.toBeNull();
  });
  it("an unconfirmed check keeps the application from being ready", () => {
    expect(nextStatus("awaiting_approval", { missing: [{ kind: "eligibility_check", key: "elig:a1", labelHe: "x" }], eligibilityScore: 80, blocking: false, deadline: null })).toBe("missing_info");
  });
});

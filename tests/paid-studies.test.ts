import { describe, expect, it } from "vitest";
import { audienceFrom, mentionsPay, payPhrase, trialRow } from "../src/lib/paid-studies/discover";

describe("paid studies parsing", () => {
  it("detects payment in Hebrew and English", () => {
    expect(mentionsPay("ניתן להשתתף בניסויים בתשלום במערכת SONA")).toBe(true);
    expect(mentionsPay("Participants will receive compensation for their time")).toBe(true);
    expect(mentionsPay("Healthy volunteers, $50 per visit")).toBe(true);
    expect(mentionsPay("The study is unpaid and voluntary")).toBe(false);
    expect(mentionsPay("השתתפות תמורת קרדיט בקורס")).toBe(false);
    expect(mentionsPay("compensatory hyperinsulinemia was observed")).toBe(false);
    expect(mentionsPay("Volunteers will be compensated for their time")).toBe(true);
    expect(mentionsPay("students take part in research tasks for payment or course credit")).toBe(true);
  });
  it("reads the amount", () => {
    expect(payPhrase("התשלום הוא 40 ש\"ח לשעה")).toBe('40 ש"ח לשעה');
    expect(payPhrase("you will be paid $25 per hour")).toBe("$25 per hour");
    expect(payPhrase("בתשלום")).toBeNull();
  });
  it("reads the audience", () => {
    expect(audienceFrom("המערכת פתוחה גם לקהל הרחב")).toBe("public");
    expect(audienceFrom("Open to the general public aged 18+")).toBe("public");
    expect(audienceFrom("לסטודנטים באוניברסיטה בלבד")).toBe("students_of_institution");
    expect(audienceFrom("ניסויים לסטודנטים")).toBe("students");
    expect(audienceFrom("ניסויים")).toBe("unknown");
  });
  it("keeps only recruiting Israeli trials that take healthy volunteers", () => {
    const base = {
      protocolSection: {
        identificationModule: { nctId: "NCT01", briefTitle: "Vaccine study" },
        statusModule: { overallStatus: "RECRUITING" },
        eligibilityModule: { healthyVolunteers: true, eligibilityCriteria: "Participants will be compensated for their time", minimumAge: "18 Years", sex: "ALL" },
        contactsLocationsModule: { locations: [{ facility: "Sheba", city: "Ramat Gan", country: "Israel", status: "RECRUITING" }] },
      },
    };
    const r = trialRow(base)!;
    expect(r.key).toBe("ct:NCT01");
    expect(r.values.payMentioned).toBe(true);
    expect(r.values.location).toBe("Sheba, Ramat Gan");
    expect(r.minAge).toBe(18);
    expect(r.maxAge).toBeNull();
    expect(trialRow({ protocolSection: { ...base.protocolSection, eligibilityModule: { healthyVolunteers: false } } })).toBeNull();
    expect(trialRow({ protocolSection: { ...base.protocolSection, contactsLocationsModule: { locations: [{ country: "Germany" }] } } })).toBeNull();
  });
});

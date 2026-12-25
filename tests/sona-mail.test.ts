import { describe, expect, it } from "vitest";
import { parseSonaMail, redact } from "../src/lib/paid-studies/sona-mail";

const from = "מערכת הרשמה לניסויים <biu-admin@sona-systems.net>";

describe("Sona emails", () => {
  it("ignores account emails and never keeps credentials", () => {
    expect(parseSonaMail({ id: "1", from, subject: "מידע אישי למערכת הרשמה לניסויים", body: "שם משתמש: x\nסיסמה: abc123\nhttps://biu.sona-systems.com" })).toBeNull();
    expect(redact("שלום\nסיסמה: abc123\nתודה")).toBe("שלום\nתודה");
  });
  it("reads a new-study announcement", () => {
    const s = parseSonaMail({
      id: "2",
      from,
      subject: "ניסוי חדש זמין במערכת",
      body: "שם הניסוי: קבלת החלטות בסיכון\nמשך: 45 דקות\nמיקום: בניין 902, חדר 12\nתשלום: 40 ש\"ח\nלהרשמה: https://biu.sona-systems.com/exp_info.aspx?experiment_id=731",
    })!;
    expect(s.key).toBe("sona:biu:731");
    expect(s.title).toBe("קבלת החלטות בסיכון");
    expect(s.institution).toBe("אוניברסיטת בר-אילן");
    expect(s.payMentioned).toBe(true);
    expect(s.payText).toBe('40 ש"ח');
    expect(s.duration).toBe("45 דקות");
    expect(s.signupUrl).toBe("https://biu.sona-systems.com/exp_info.aspx?experiment_id=731");
    expect(s.online).toBe(false);
  });
  it("reads an English announcement and tells credit from pay", () => {
    const s = parseSonaMail({
      id: "3",
      from: "biu-admin@sona-systems.net",
      subject: "New study available",
      body: "A new study has been added.\nStudy Name: Memory online\nCredits: 0.5\nhttps://biu.sona-systems.com/exp_info.aspx?experiment_id=9",
    })!;
    expect(s.payMentioned).toBe(false);
    expect(s.online).toBe(true);
  });
  it("ignores mail that is not from a Sona system", () => {
    expect(parseSonaMail({ id: "4", from: "info@milgapo.co.il", subject: "ניסוי חדש", body: "40 ש\"ח" })).toBeNull();
  });
});

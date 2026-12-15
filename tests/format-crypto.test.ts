import { describe, expect, it, beforeAll } from "vitest";
import { randomBytes } from "node:crypto";
import { formatDate, formatMoney, parseIsraeliDate } from "@/lib/format";

beforeAll(() => {
  process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("Israeli formatting", () => {
  it("dates are DD/MM/YYYY", () => {
    expect(formatDate("2027-03-05")).toBe("05/03/2027");
    expect(parseIsraeliDate("5/3/2027")).toBe("2027-03-05");
    expect(parseIsraeliDate("31/02/2027")).toBeNull();
    expect(parseIsraeliDate("31012024")).toBe("2024-01-31");
    expect(parseIsraeliDate("31.1.2024")).toBe("2024-01-31");
    expect(parseIsraeliDate(" 31 / 01 / 2024 ")).toBe("2024-01-31");
  });
  it("money defaults to shekels", () => {
    expect(formatMoney(5000)).toContain("₪");
    expect(formatMoney(2000, "USD")).toMatch(/\$|US/);
  });
});

describe("encryption", () => {
  it("round-trips strings and buffers, detects tampering", async () => {
    const { encryptString, decryptString, encryptBuffer, decryptBuffer } = await import("@/lib/crypto");
    const c = encryptString("123456782");
    expect(c).not.toContain("123456782");
    expect(decryptString(c)).toBe("123456782");
    const b = encryptBuffer(Buffer.from("קובץ"));
    expect(decryptBuffer(b).toString()).toBe("קובץ");
    b[b.length - 1] ^= 1;
    expect(() => decryptBuffer(b)).toThrow();
  });
});

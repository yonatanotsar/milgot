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

describe("uploaded file type detection", () => {
  it("recognises a PDF or photo that the phone sent without a type", async () => {
    const { detectMimeType } = await import("../src/lib/documents");
    expect(detectMimeType(Buffer.from("%PDF-1.7\n..."), "אישור", "application/octet-stream")).toBe("application/pdf");
    expect(detectMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), "photo", "")).toBe("image/jpeg");
    expect(detectMimeType(Buffer.from("\0\0\0\x18ftypheic\0\0", "latin1"), "IMG_1.HEIC", "")).toBe("image/heic");
    expect(detectMimeType(Buffer.from("שלום"), "notes.txt", "")).toBe("text/plain");
    expect(detectMimeType(Buffer.from("MZ..."), "app.exe", "application/x-msdownload")).toBe("application/x-msdownload");
  });
});

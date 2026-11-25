import { describe, expect, it } from "vitest";
import { normalizePhone } from "../src/lib/whatsapp/phone";
import { countVars, fillBody, formatPhone, resolveVar } from "../src/lib/whatsapp/shared";
import { buildComponents, renderBody } from "../src/lib/whatsapp/broadcast";
import { nextSendTime } from "../src/lib/whatsapp/series";

describe("normalizePhone", () => {
  it("handles US formats", () => {
    expect(normalizePhone("(312) 555-0100", "1")).toBe("13125550100");
    expect(normalizePhone("+1 312 555 0100", "1")).toBe("13125550100");
    expect(normalizePhone("001 312 555 0100", "1")).toBe("13125550100");
  });
  it("keeps international numbers with + and rejects junk", () => {
    expect(normalizePhone("+972 52-555-1234", "1")).toBe("972525551234");
    expect(normalizePhone("12", "1")).toBeNull();
    expect(normalizePhone("", "1")).toBeNull();
  });
  it("adds a non-US default country to local numbers", () => {
    expect(normalizePhone("050 555 1234", "971")).toBe("971505551234");
    expect(normalizePhone("91234567", "968")).toBe("96891234567");
  });
});

describe("template blanks", () => {
  it("counts distinct blanks", () => expect(countVars("Hi {{1}}, {{2}} and {{1}}")).toBe(2));
  it("fills from contact fields with fallbacks", () => {
    const c = { name: "Sarah Cohen", phone: "13125550100", attributes: { city: "Chicago" } };
    expect(resolveVar({ type: "firstName" }, c)).toBe("Sarah");
    expect(resolveVar({ type: "attribute", value: "city" }, c)).toBe("Chicago");
    expect(resolveVar({ type: "attribute", value: "zip", fallback: "your area" }, c)).toBe("your area");
    expect(resolveVar({ type: "text", value: "12" }, c)).toBe("12");
    expect(fillBody("Hi {{1}}, chapter {{2}}", ["Sarah", "12"])).toBe("Hi Sarah, chapter 12");
  });
  it("builds the Cloud API components and the logged text", () => {
    const b = { variableMap: [{ type: "firstName" }, { type: "text", value: "12" }], headerMediaId: "m1", headerType: "IMAGE" };
    const r = { name: "Sarah Cohen", phone: "13125550100", attributes: {} };
    expect(buildComponents(b, r)).toEqual([
      { type: "header", parameters: [{ type: "image", image: { id: "m1" } }] },
      { type: "body", parameters: [{ type: "text", text: "Sarah" }, { type: "text", text: "12" }] },
    ]);
    expect(renderBody([{ type: "BODY", text: "Hi {{1}}, chapter {{2}}" }], b.variableMap, r)).toBe("Hi Sarah, chapter 12");
  });
  it("formats US numbers for display", () => expect(formatPhone("13125550100")).toBe("+1 312 555 0100"));
});

describe("weekly series timing", () => {
  const tz = "America/Chicago";
  it("sends at the next 9:00 local time", () => {
    const from = new Date("2026-12-01T12:00:00Z"); // 6:00 in Chicago
    expect(nextSendTime(from, 9, 0, tz).toISOString()).toBe("2026-12-01T15:00:00.000Z");
    const late = new Date("2026-12-01T20:00:00Z"); // 14:00 in Chicago → tomorrow
    expect(nextSendTime(late, 9, 0, tz).toISOString()).toBe("2026-12-02T15:00:00.000Z");
  });
  it("moves a week ahead for the next chapter", () => {
    const sent = new Date("2026-12-01T15:00:05Z");
    expect(nextSendTime(sent, 9, 7, tz).toISOString()).toBe("2026-12-08T15:00:00.000Z");
  });
});

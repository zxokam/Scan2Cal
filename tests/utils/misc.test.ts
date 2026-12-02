import { describe, it, expect } from "vitest";
import { formatBytes, uid, friendlyError, cn } from "@/utils/misc";

describe("misc utils", () => {
  it("formats bytes humanely", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });

  it("generates unique ids with prefix", () => {
    const a = uid("evt-");
    const b = uid("evt-");
    expect(a).not.toBe(b);
    expect(a.startsWith("evt-")).toBe(true);
  });

  it("extracts friendly error messages", () => {
    expect(friendlyError(new Error("boom"))).toBe("boom");
    expect(friendlyError("plain string")).toBe("plain string");
    expect(friendlyError(undefined)).toMatch(/Something went wrong/);
  });

  it("joins class names", () => {
    expect(cn("a", false && "b", "c")).toBe("a c");
  });
});

import { describe, it, expect } from "vitest";
import { shouldRunAt } from "../src/scheduler";

describe("shouldRunAt", () => {
  it("matches every-minute cron at any time", () => {
    expect(shouldRunAt("* * * * *", new Date(2026, 2, 25, 9, 0))).toBe(true);
  });

  it("matches specific hour/minute", () => {
    expect(shouldRunAt("0 9 * * *", new Date(2026, 2, 25, 9, 0))).toBe(true);
    expect(shouldRunAt("0 9 * * *", new Date(2026, 2, 25, 10, 0))).toBe(false);
  });

  it("matches day of week (1=Monday)", () => {
    // 2026-03-25 is a Wednesday (day 3)
    expect(shouldRunAt("0 9 * * 3", new Date(2026, 2, 25, 9, 0))).toBe(true);
    expect(shouldRunAt("0 9 * * 1", new Date(2026, 2, 25, 9, 0))).toBe(false);
  });

  it("matches day of month", () => {
    expect(shouldRunAt("0 9 25 * *", new Date(2026, 2, 25, 9, 0))).toBe(true);
    expect(shouldRunAt("0 9 1 * *", new Date(2026, 2, 25, 9, 0))).toBe(false);
  });
});

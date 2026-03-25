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

  it("treats dayOfWeek 7 as Sunday (alias for 0)", () => {
    // 2026-03-22 is a Sunday (getDay() === 0)
    const sunday = new Date(2026, 2, 22, 9, 0);
    expect(shouldRunAt("0 9 * * 7", sunday)).toBe(true);
    expect(shouldRunAt("0 9 * * 0", sunday)).toBe(true);
  });

  it("handles range ending in 7 (1-7 means Mon-Sun)", () => {
    const sunday = new Date(2026, 2, 22, 9, 0);    // Sunday
    const wednesday = new Date(2026, 2, 25, 9, 0);  // Wednesday
    expect(shouldRunAt("0 9 * * 1-7", sunday)).toBe(true);
    expect(shouldRunAt("0 9 * * 1-7", wednesday)).toBe(true);
  });
});

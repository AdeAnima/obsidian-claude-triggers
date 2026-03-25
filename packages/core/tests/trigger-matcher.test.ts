import { describe, it, expect } from "vitest";
import { matchTrigger } from "../src/trigger-matcher";
import type { Trigger, VaultEvent } from "../src/types";

const baseTrigger: Trigger = {
  id: "t1",
  name: "Test",
  enabled: true,
  event: {
    type: "create",
    filters: {},
  },
  prompt: "test",
  options: {
    timeoutSeconds: 60,
    debounceMs: 2000,
    workingDirectory: "vault",
    resumable: false,
  },
};

const baseEvent: VaultEvent = {
  type: "create",
  filePath: "_inbox/note.md",
  fileName: "note.md",
  folder: "_inbox",
  extension: ".md",
};

describe("matchTrigger", () => {
  it("matches when event type matches and no filters", () => {
    expect(matchTrigger(baseTrigger, baseEvent)).toBe(true);
  });

  it("does not match when event type differs", () => {
    const event = { ...baseEvent, type: "modify" as const };
    expect(matchTrigger(baseTrigger, event)).toBe(false);
  });

  it("does not match when trigger is disabled", () => {
    const trigger = { ...baseTrigger, enabled: false };
    expect(matchTrigger(trigger, baseEvent)).toBe(false);
  });

  it("matches folder filter (recursive)", () => {
    const trigger = {
      ...baseTrigger,
      event: { ...baseTrigger.event, filters: { folders: ["_inbox"] } },
    };
    expect(matchTrigger(trigger, baseEvent)).toBe(true);
    expect(matchTrigger(trigger, { ...baseEvent, filePath: "other/note.md", folder: "other" })).toBe(false);
  });

  it("matches nested folder", () => {
    const trigger = {
      ...baseTrigger,
      event: { ...baseTrigger.event, filters: { folders: ["_inbox"] } },
    };
    const event = { ...baseEvent, filePath: "_inbox/sub/note.md", folder: "_inbox/sub" };
    expect(matchTrigger(trigger, event)).toBe(true);
  });

  it("matches extension filter", () => {
    const trigger = {
      ...baseTrigger,
      event: { ...baseTrigger.event, filters: { extensions: [".md"] } },
    };
    expect(matchTrigger(trigger, baseEvent)).toBe(true);
    expect(matchTrigger(trigger, { ...baseEvent, extension: ".canvas" })).toBe(false);
  });

  it("matches extension filter with mixed dot formats", () => {
    // Filter has "md" (no dot), event has ".md" (with dot)
    const trigger = {
      ...baseTrigger,
      event: { ...baseTrigger.event, filters: { extensions: ["md"] } },
    };
    expect(matchTrigger(trigger, baseEvent)).toBe(true);

    // Filter has ".canvas" (with dot), event has "canvas" (no dot)
    const triggerDot = {
      ...baseTrigger,
      event: { ...baseTrigger.event, filters: { extensions: [".canvas"] } },
    };
    expect(matchTrigger(triggerDot, { ...baseEvent, extension: "canvas" })).toBe(true);
  });

  it("matches namePattern regex", () => {
    const trigger = {
      ...baseTrigger,
      event: { ...baseTrigger.event, filters: { namePattern: "^note" } },
    };
    expect(matchTrigger(trigger, baseEvent)).toBe(true);
    expect(matchTrigger(trigger, { ...baseEvent, fileName: "other.md" })).toBe(false);
  });

  it("AND-combines all filters", () => {
    const trigger = {
      ...baseTrigger,
      event: {
        ...baseTrigger.event,
        filters: { folders: ["_inbox"], extensions: [".md"], namePattern: "^note" },
      },
    };
    expect(matchTrigger(trigger, baseEvent)).toBe(true);
    expect(matchTrigger(trigger, { ...baseEvent, extension: ".canvas" })).toBe(false);
  });

  it("skips schedule triggers", () => {
    const trigger = {
      ...baseTrigger,
      event: { type: "schedule" as const, cron: "0 9 * * *", filters: {} },
    };
    expect(matchTrigger(trigger, baseEvent)).toBe(false);
  });
});

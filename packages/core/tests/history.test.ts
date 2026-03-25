import { describe, it, expect, beforeEach } from "vitest";
import { HistoryManager } from "../src/history";
import type { HistoryEntry } from "../src/types";

function makeEntry(overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    triggerId: "t1",
    triggerName: "Test",
    sessionId: "sess-1",
    timestamp: new Date().toISOString(),
    duration: 1000,
    status: "completed",
    outputPreview: "done",
    error: null,
    ...overrides,
  };
}

describe("HistoryManager", () => {
  let manager: HistoryManager;

  beforeEach(() => {
    manager = new HistoryManager({ maxEntries: 3 });
  });

  it("adds entries", () => {
    manager.add(makeEntry());
    expect(manager.getAll()).toHaveLength(1);
  });

  it("prunes to maxEntries", () => {
    manager.add(makeEntry({ triggerId: "a" }));
    manager.add(makeEntry({ triggerId: "b" }));
    manager.add(makeEntry({ triggerId: "c" }));
    manager.add(makeEntry({ triggerId: "d" }));
    expect(manager.getAll()).toHaveLength(3);
    // oldest (a) should be dropped
    expect(manager.getAll()[0].triggerId).toBe("b");
  });

  it("serializes and deserializes", () => {
    manager.add(makeEntry());
    const json = manager.serialize();
    const restored = HistoryManager.deserialize(json, { maxEntries: 3 });
    expect(restored.getAll()).toHaveLength(1);
  });

  it("clears all entries", () => {
    manager.add(makeEntry());
    manager.clear();
    expect(manager.getAll()).toHaveLength(0);
  });
});

import { describe, it, expect } from "vitest";
import { parseClaudeOutput } from "../src/claude-runner";

describe("parseClaudeOutput", () => {
  it("parses successful JSON output", () => {
    const json = JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      session_id: "abc-123",
      result: "Done! Added 3 tags.",
      duration_ms: 5000,
    });
    const result = parseClaudeOutput(json);
    expect(result.is_error).toBe(false);
    expect(result.session_id).toBe("abc-123");
    expect(result.result).toBe("Done! Added 3 tags.");
    expect(result.duration_ms).toBe(5000);
  });

  it("parses error output", () => {
    const json = JSON.stringify({
      type: "result",
      subtype: "error",
      is_error: true,
      session_id: "abc-456",
      result: "Permission denied",
      duration_ms: 100,
    });
    const result = parseClaudeOutput(json);
    expect(result.is_error).toBe(true);
    expect(result.result).toBe("Permission denied");
  });

  it("throws on invalid JSON", () => {
    expect(() => parseClaudeOutput("not json")).toThrow();
  });

  it("throws on missing session_id", () => {
    const json = JSON.stringify({ type: "result", result: "ok" });
    expect(() => parseClaudeOutput(json)).toThrow("session_id");
  });
});

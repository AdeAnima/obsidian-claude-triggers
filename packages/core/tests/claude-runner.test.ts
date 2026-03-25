import { describe, it, expect, vi } from "vitest";
import { parseClaudeOutput, runClaude } from "../src/claude-runner";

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

describe("runClaude", () => {
  it("calls onComplete only once when spawn fails", async () => {
    const onComplete = vi.fn();
    const { promise } = await new Promise<{ promise: Promise<void> }>((outerResolve) => {
      const completionPromise = new Promise<void>((resolve) => {
        onComplete.mockImplementation(() => resolve());
      });
      runClaude({
        claudePath: "/nonexistent/binary/path",
        prompt: "test",
        cwd: "/tmp",
        timeoutMs: 5000,
        onComplete,
      });
      outerResolve({ promise: completionPromise });
    });

    await promise;
    // Give time for any second callback to fire
    await new Promise((r) => setTimeout(r, 100));

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(null, expect.stringContaining("Failed to spawn claude"));
  });
});

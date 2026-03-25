import { spawn, type ChildProcess } from "child_process";
import { TIMEOUT_ERROR, type ClaudeResult } from "./types";

export function parseClaudeOutput(stdout: string): ClaudeResult {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error(`Failed to parse Claude output as JSON: ${stdout.slice(0, 200)}`);
  }

  if (typeof parsed.session_id !== "string") {
    throw new Error(`Missing session_id in Claude output`);
  }

  return {
    type: String(parsed.type ?? ""),
    subtype: String(parsed.subtype ?? ""),
    is_error: Boolean(parsed.is_error),
    session_id: parsed.session_id as string,
    result: String(parsed.result ?? ""),
    duration_ms: Number(parsed.duration_ms ?? 0),
  };
}

export interface RunClaudeOptions {
  claudePath: string;
  prompt: string;
  cwd: string;
  extraFlags?: string[];
  timeoutMs: number;
  onComplete: (result: ClaudeResult | null, error: string | null) => void;
}

export function runClaude(options: RunClaudeOptions): { process: ChildProcess; abort: () => void } {
  const args = ["-p", options.prompt, "--output-format", "json", "--cwd", options.cwd];
  if (options.extraFlags) {
    args.push(...options.extraFlags);
  }

  const proc = spawn(options.claudePath, args, {
    cwd: options.cwd,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  let killed = false;
  let completed = false;
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  let killHandle: ReturnType<typeof setTimeout> | null = null;

  proc.stdout?.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });

  proc.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });

  // Timeout: SIGTERM, then SIGKILL after 5s
  timeoutHandle = setTimeout(() => {
    killed = true;
    proc.kill("SIGTERM");
    killHandle = setTimeout(() => {
      proc.kill("SIGKILL");
    }, 5000);
  }, options.timeoutMs);

  proc.on("close", (code) => {
    if (completed) return;
    completed = true;
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (killHandle) clearTimeout(killHandle);

    if (killed) {
      options.onComplete(null, TIMEOUT_ERROR);
      return;
    }

    if (code !== 0) {
      options.onComplete(null, stderr || `Process exited with code ${code}`);
      return;
    }

    try {
      const result = parseClaudeOutput(stdout);
      if (result.is_error) {
        options.onComplete(result, result.result);
      } else {
        options.onComplete(result, null);
      }
    } catch (e) {
      options.onComplete(null, `Failed to parse output: ${(e as Error).message}`);
    }
  });

  proc.on("error", (err) => {
    if (completed) return;
    completed = true;
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (killHandle) clearTimeout(killHandle);
    options.onComplete(null, `Failed to spawn claude: ${err.message}`);
  });

  return {
    process: proc,
    abort: () => {
      killed = true;
      proc.kill("SIGTERM");
    },
  };
}

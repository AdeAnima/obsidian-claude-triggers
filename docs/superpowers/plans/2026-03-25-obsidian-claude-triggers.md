# Obsidian Claude Triggers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an Obsidian plugin that triggers Claude Code CLI sessions in response to vault events and cron schedules.

**Architecture:** pnpm monorepo with two packages — `core` (pure TS, testable logic) and `obsidian-plugin` (Obsidian wrapper that wires vault events to core). Core handles trigger matching, template resolution, execution queue, and CLI spawning. Plugin handles event subscription, settings UI, and Obsidian notifications.

**Tech Stack:** TypeScript, esbuild, vitest, pnpm workspaces, Obsidian Plugin API, Node.js `child_process`

**Spec:** `docs/superpowers/specs/2026-03-25-obsidian-claude-triggers-design.md`

### Review Amendments (apply during implementation)

These issues were identified in plan review and must be addressed in the relevant tasks:

1. **Per-trigger debounce** — Event listener (Task 11) should forward raw events. Debounce moves to `main.ts` `handleVaultEvent()` — debounce per `trigger.id + filePath` using each trigger's `debounceMs`. Trailing-edge.
2. **Task 15** — Implementing agent should expand the three settings tabs with full code following Obsidian `Setting` API patterns from Task 13. Include: trigger list with toggle/edit/delete, history list with status badges, status display with health results.
3. **Test button** — Add to trigger editor modal (Task 14): opens file picker, runs trigger once on selected file, shows result in Notice.
4. **Welcome modal** — Add to `main.ts` `onload()` (Task 12): if `this.triggers.length === 0`, show modal offering to create first trigger.
5. **Resume button** — History tab entries with non-null `sessionId` get a "Resume" button that runs `claude --resume <sessionId>`.
6. **Health check auth** — Task 10: run `claude auth status` to verify authentication separately from CLI presence.
7. **`--cwd` flag** — Task 5 `runClaude`: add `"--cwd", options.cwd` to args array (in addition to `spawn`'s `cwd` option, the CLI flag ensures Claude's project context resolves correctly).
8. **Scheduler double-fire guard** — Task 8: track `lastFiredMinute` (as `YYYY-MM-DD-HH-mm` string), skip if same. Tick every 15s instead of 60s to avoid missing minutes on wake.
9. **Temp file extension** — Task 12: derive temp file extension from source file, not hardcoded `.md`.
10. **Trigger validation** — Task 14: validate name non-empty, prompt non-empty, cron valid (for schedule type) before saving.

---

## File Map

### `packages/core/`

| File | Responsibility |
|---|---|
| `src/types.ts` | All shared types: Trigger, TriggerEvent, Job, HistoryEntry, Settings, ClaudeResult |
| `src/trigger-matcher.ts` | Match vault events against trigger configs (filters, event type) |
| `src/template-resolver.ts` | Resolve `{{variables}}` in prompt strings, handle `{{content}}` and `{{contentFile}}` |
| `src/queue.ts` | FIFO execution queue with concurrency control, deduplication, timeout |
| `src/claude-runner.ts` | Spawn `claude -p` child process, parse JSON output, extract session_id |
| `src/history.ts` | Read/write/prune execution history with atomic file writes |
| `src/scheduler.ts` | Evaluate cron expressions, manage scheduled trigger intervals |
| `tests/trigger-matcher.test.ts` | Unit tests for matching logic |
| `tests/template-resolver.test.ts` | Unit tests for variable interpolation |
| `tests/queue.test.ts` | Unit tests for queue behavior (concurrency, dedup, overflow) |
| `tests/claude-runner.test.ts` | Unit tests for CLI output parsing (mocked spawn) |
| `tests/history.test.ts` | Unit tests for history read/write/prune |
| `tests/scheduler.test.ts` | Unit tests for cron evaluation |

### `packages/obsidian-plugin/`

| File | Responsibility |
|---|---|
| `src/main.ts` | Plugin lifecycle: onload/onunload, wire events, init queue |
| `src/event-listener.ts` | Subscribe to vault.on() events, debounce, create-modify suppression |
| `src/settings-tab.ts` | Four-tab settings UI: General, Triggers, History, Status |
| `src/trigger-editor.ts` | Modal for creating/editing a trigger |
| `src/history-view.ts` | Render execution history list with status badges |
| `src/health-check.ts` | Detect claude CLI, check version, validate auth |
| `manifest.json` | Obsidian plugin manifest |
| `styles.css` | Plugin styles |

### `setup/`

| File | Responsibility |
|---|---|
| `install.sh` | Preflight checks, build, symlink into vault, optional launchd setup |
| `uninstall.sh` | Remove symlink and launchd plist |
| `preflight-check.sh` | Standalone environment validation |
| `com.obsidian-claude-triggers.plist` | launchd template for launch-at-login |

---

## Task 1: Monorepo Scaffolding

**Files:**
- Create: `package.json` (root)
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `.gitignore`
- Create: `packages/core/package.json`
- Create: `packages/core/tsconfig.json`
- Create: `packages/obsidian-plugin/package.json`
- Create: `packages/obsidian-plugin/tsconfig.json`
- Create: `packages/obsidian-plugin/manifest.json`
- Create: `packages/obsidian-plugin/esbuild.config.mjs`

- [ ] **Step 1: Create root package.json**

```json
{
  "name": "obsidian-claude-triggers",
  "private": true,
  "scripts": {
    "build": "pnpm -r build",
    "dev": "pnpm -r --parallel dev",
    "test": "pnpm -r test",
    "lint": "tsc --noEmit -p packages/core/tsconfig.json"
  },
  "devDependencies": {
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 2: Create pnpm-workspace.yaml**

```yaml
packages:
  - "packages/*"
```

- [ ] **Step 3: Create tsconfig.base.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "./dist",
    "rootDir": "./src"
  }
}
```

- [ ] **Step 4: Create .gitignore**

```
node_modules/
dist/
main.js
*.js.map
.DS_Store
```

- [ ] **Step 5: Create packages/core/package.json**

```json
{
  "name": "@obsidian-claude-triggers/core",
  "version": "0.1.0",
  "private": true,
  "main": "src/index.ts",
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "build": "tsc --noEmit"
  },
  "devDependencies": {
    "vitest": "^3.0.0"
  }
}
```

- [ ] **Step 6: Create packages/core/tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*", "tests/**/*"]
}
```

- [ ] **Step 7: Create packages/obsidian-plugin/package.json**

```json
{
  "name": "obsidian-claude-triggers",
  "version": "0.1.0",
  "private": true,
  "main": "main.js",
  "scripts": {
    "build": "node esbuild.config.mjs production",
    "dev": "node esbuild.config.mjs"
  },
  "dependencies": {
    "@obsidian-claude-triggers/core": "workspace:*"
  },
  "devDependencies": {
    "obsidian": "^1.7.2",
    "esbuild": "^0.25.0",
    "builtin-modules": "^4.0.0",
    "@types/node": "^22.0.0"
  }
}
```

- [ ] **Step 8: Create packages/obsidian-plugin/tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src",
    "types": ["node"]
  },
  "include": ["src/**/*"]
}
```

- [ ] **Step 9: Create packages/obsidian-plugin/manifest.json**

```json
{
  "id": "claude-triggers",
  "name": "Claude Triggers",
  "version": "0.1.0",
  "minAppVersion": "1.12.0",
  "description": "Trigger Claude Code CLI sessions from vault events and schedules",
  "author": "Marten Westphal",
  "isDesktopOnly": true
}
```

- [ ] **Step 10: Create packages/obsidian-plugin/esbuild.config.mjs**

```javascript
import esbuild from "esbuild";
import process from "process";
import builtins from "builtin-modules";

const prod = process.argv[2] === "production";

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtins,
  ],
  format: "cjs",
  target: "ES2022",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  outfile: "main.js",
});

if (prod) {
  await context.rebuild();
  process.exit(0);
} else {
  await context.watch();
}
```

- [ ] **Step 11: Install dependencies and verify build**

Run: `cd ~/Code/obsidian-claude-triggers && pnpm install`
Expected: Dependencies installed, workspace links created

Run: `pnpm lint`
Expected: No errors (no source files yet, just config validation)

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "feat: scaffold monorepo with core and obsidian-plugin packages"
```

---

## Task 2: Core Types

**Files:**
- Create: `packages/core/src/types.ts`
- Create: `packages/core/src/index.ts`

- [ ] **Step 1: Create types.ts with all shared types**

```typescript
// Trigger event types
export type TriggerEventType = "create" | "modify" | "rename" | "delete" | "schedule";

export interface TriggerFilters {
  folders?: string[];
  extensions?: string[];
  namePattern?: string | null;
}

export interface TriggerEvent {
  type: TriggerEventType;
  cron?: string; // only for schedule type
  filters: TriggerFilters;
}

export interface TriggerOptions {
  timeoutSeconds: number;
  debounceMs: number;
  workingDirectory: "vault";
  claudeFlags?: string[];
  resumable: boolean;
  retryOnFailure?: boolean;
}

export interface Trigger {
  id: string;
  name: string;
  enabled: boolean;
  event: TriggerEvent;
  prompt: string;
  options: TriggerOptions;
}

export interface TriggerStore {
  schemaVersion: number;
  triggers: Trigger[];
}

// Vault event context passed from Obsidian to core
export interface VaultEvent {
  type: Exclude<TriggerEventType, "schedule">;
  filePath: string; // vault-relative
  fileName: string;
  folder: string;
  extension: string;
  oldPath?: string; // for rename events
}

// Template resolution context
export interface TemplateContext {
  filePath: string;
  fileName: string;
  folder: string;
  vaultPath: string;
  content?: string;
  contentFile?: string;
}

// Execution
export type JobStatus = "pending" | "running" | "completed" | "failed" | "timed_out";

export interface Job {
  id: string;
  triggerId: string;
  triggerName: string;
  prompt: string; // resolved prompt
  status: JobStatus;
  vaultPath: string;
  claudeFlags?: string[];
  timeoutSeconds: number;
  retryOnFailure: boolean;
  resumable: boolean;
  filePath?: string; // for deduplication
  createdAt: number;
}

export interface ClaudeResult {
  type: string;
  subtype: string;
  is_error: boolean;
  session_id: string;
  result: string;
  duration_ms: number;
}

export interface HistoryEntry {
  triggerId: string;
  triggerName: string;
  sessionId: string | null;
  timestamp: string; // ISO 8601
  duration: number; // ms
  status: "completed" | "failed" | "timed_out";
  outputPreview: string | null;
  error: string | null;
}

// Settings
export interface PluginSettings {
  claudePath: string;
  defaultConcurrency: number;
  defaultTimeoutSeconds: number;
  maxQueueSize: number;
  globalEnabled: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  claudePath: "claude",
  defaultConcurrency: 1,
  defaultTimeoutSeconds: 60,
  maxQueueSize: 20,
  globalEnabled: true,
};
```

- [ ] **Step 2: Create index.ts barrel export**

```typescript
export * from "./types";
```

- [ ] **Step 3: Verify it compiles**

Run: `cd ~/Code/obsidian-claude-triggers && pnpm lint`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: add core type definitions"
```

---

## Task 3: Trigger Matcher

**Files:**
- Create: `packages/core/src/trigger-matcher.ts`
- Create: `packages/core/tests/trigger-matcher.test.ts`

- [ ] **Step 1: Write tests for trigger matching**

```typescript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/core && pnpm test`
Expected: FAIL — `matchTrigger` not found

- [ ] **Step 3: Implement trigger-matcher.ts**

```typescript
import type { Trigger, VaultEvent } from "./types";

export function matchTrigger(trigger: Trigger, event: VaultEvent): boolean {
  if (!trigger.enabled) return false;
  if (trigger.event.type === "schedule") return false;
  if (trigger.event.type !== event.type) return false;

  const { filters } = trigger.event;

  if (filters.folders && filters.folders.length > 0) {
    const matchesFolder = filters.folders.some(
      (folder) => event.filePath.startsWith(folder + "/") || event.folder === folder
    );
    if (!matchesFolder) return false;
  }

  if (filters.extensions && filters.extensions.length > 0) {
    if (!filters.extensions.includes(event.extension)) return false;
  }

  if (filters.namePattern) {
    const regex = new RegExp(filters.namePattern);
    if (!regex.test(event.fileName)) return false;
  }

  return true;
}

export function findMatchingTriggers(triggers: Trigger[], event: VaultEvent): Trigger[] {
  return triggers.filter((t) => matchTrigger(t, event));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/core && pnpm test`
Expected: All tests PASS

- [ ] **Step 5: Update index.ts**

```typescript
export * from "./types";
export * from "./trigger-matcher";
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: implement trigger matcher with filter logic"
```

---

## Task 4: Template Resolver

**Files:**
- Create: `packages/core/src/template-resolver.ts`
- Create: `packages/core/tests/template-resolver.test.ts`

- [ ] **Step 1: Write tests**

```typescript
import { describe, it, expect } from "vitest";
import { resolveTemplate } from "../src/template-resolver";
import type { TemplateContext } from "../src/types";

const ctx: TemplateContext = {
  filePath: "_inbox/my note.md",
  fileName: "my note.md",
  folder: "_inbox",
  vaultPath: "/Users/test/vault",
  content: "# Hello\nWorld",
};

describe("resolveTemplate", () => {
  it("resolves {{filePath}}", () => {
    expect(resolveTemplate("file: {{filePath}}", ctx)).toBe("file: _inbox/my note.md");
  });

  it("resolves {{fileName}}", () => {
    expect(resolveTemplate("name: {{fileName}}", ctx)).toBe("name: my note.md");
  });

  it("resolves {{folder}}", () => {
    expect(resolveTemplate("in {{folder}}", ctx)).toBe("in _inbox");
  });

  it("resolves {{vaultPath}}", () => {
    expect(resolveTemplate("vault: {{vaultPath}}", ctx)).toBe("vault: /Users/test/vault");
  });

  it("resolves {{content}}", () => {
    expect(resolveTemplate("content: {{content}}", ctx)).toBe("content: # Hello\nWorld");
  });

  it("resolves {{contentFile}}", () => {
    const ctxWithFile = { ...ctx, contentFile: "/tmp/abc123.md" };
    expect(resolveTemplate("read {{contentFile}}", ctxWithFile)).toBe("read /tmp/abc123.md");
  });

  it("resolves multiple variables", () => {
    const result = resolveTemplate("{{fileName}} in {{folder}}", ctx);
    expect(result).toBe("my note.md in _inbox");
  });

  it("leaves unknown variables as-is", () => {
    expect(resolveTemplate("{{unknown}}", ctx)).toBe("{{unknown}}");
  });

  it("handles empty prompt", () => {
    expect(resolveTemplate("", ctx)).toBe("");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/core && pnpm test`
Expected: FAIL — `resolveTemplate` not found

- [ ] **Step 3: Implement template-resolver.ts**

```typescript
import type { TemplateContext } from "./types";

const VARIABLE_REGEX = /\{\{(\w+)\}\}/g;

const VARIABLE_MAP: Record<string, keyof TemplateContext> = {
  filePath: "filePath",
  fileName: "fileName",
  folder: "folder",
  vaultPath: "vaultPath",
  content: "content",
  contentFile: "contentFile",
};

export function resolveTemplate(template: string, context: TemplateContext): string {
  return template.replace(VARIABLE_REGEX, (match, varName: string) => {
    const key = VARIABLE_MAP[varName];
    if (key && context[key] !== undefined) {
      return String(context[key]);
    }
    return match; // leave unknown variables as-is
  });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/core && pnpm test`
Expected: All tests PASS

- [ ] **Step 5: Update index.ts**

```typescript
export * from "./types";
export * from "./trigger-matcher";
export * from "./template-resolver";
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: implement template variable resolver"
```

---

## Task 5: Claude Runner

**Files:**
- Create: `packages/core/src/claude-runner.ts`
- Create: `packages/core/tests/claude-runner.test.ts`

- [ ] **Step 1: Write tests for output parsing**

```typescript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/core && pnpm test`
Expected: FAIL

- [ ] **Step 3: Implement claude-runner.ts**

```typescript
import { spawn, type ChildProcess } from "child_process";
import type { ClaudeResult, Job } from "./types";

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
  const args = ["-p", options.prompt, "--output-format", "json"];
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
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (killHandle) clearTimeout(killHandle);

    if (killed) {
      options.onComplete(null, "Process timed out");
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/core && pnpm test`
Expected: All tests PASS (only parseClaudeOutput is unit-tested; runClaude is integration-tested later)

- [ ] **Step 5: Update index.ts**

```typescript
export * from "./types";
export * from "./trigger-matcher";
export * from "./template-resolver";
export * from "./claude-runner";
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: implement claude CLI runner with JSON parsing and timeout"
```

---

## Task 6: Execution Queue

**Files:**
- Create: `packages/core/src/queue.ts`
- Create: `packages/core/tests/queue.test.ts`

- [ ] **Step 1: Write tests for queue behavior**

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ExecutionQueue } from "../src/queue";
import type { Job } from "../src/types";

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    id: crypto.randomUUID(),
    triggerId: "t1",
    triggerName: "Test",
    prompt: "test prompt",
    status: "pending",
    vaultPath: "/vault",
    timeoutSeconds: 60,
    retryOnFailure: false,
    resumable: false,
    createdAt: Date.now(),
    ...overrides,
  };
}

describe("ExecutionQueue", () => {
  let executor: ReturnType<typeof vi.fn>;
  let queue: ExecutionQueue;

  beforeEach(() => {
    executor = vi.fn((_job, done) => {
      setTimeout(() => done(null, null), 10);
    });
    queue = new ExecutionQueue({ concurrency: 1, maxQueueSize: 5, executor });
  });

  it("executes a single job", async () => {
    const job = makeJob();
    queue.enqueue(job);
    await vi.waitFor(() => expect(executor).toHaveBeenCalledOnce());
  });

  it("respects concurrency limit", async () => {
    let running = 0;
    let maxRunning = 0;
    executor.mockImplementation((_job: Job, done: () => void) => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      setTimeout(() => { running--; done(null, null); }, 50);
    });

    queue.enqueue(makeJob());
    queue.enqueue(makeJob());
    queue.enqueue(makeJob());

    await vi.waitFor(() => expect(executor).toHaveBeenCalledTimes(3), { timeout: 500 });
    expect(maxRunning).toBe(1);
  });

  it("drops jobs when queue is full", () => {
    const onDrop = vi.fn();
    queue = new ExecutionQueue({
      concurrency: 0, // never start processing
      maxQueueSize: 2,
      executor,
      onDrop,
    });
    queue.enqueue(makeJob());
    queue.enqueue(makeJob());
    const dropped = makeJob();
    queue.enqueue(dropped);
    expect(onDrop).toHaveBeenCalledWith(dropped);
  });

  it("deduplicates jobs with same trigger+file", () => {
    queue = new ExecutionQueue({ concurrency: 0, maxQueueSize: 5, executor });
    queue.enqueue(makeJob({ triggerId: "t1", filePath: "a.md", prompt: "old" }));
    queue.enqueue(makeJob({ triggerId: "t1", filePath: "a.md", prompt: "new" }));
    expect(queue.size).toBe(1);
    expect(queue.peek()?.prompt).toBe("new");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/core && pnpm test`
Expected: FAIL

- [ ] **Step 3: Implement queue.ts**

```typescript
import type { Job, ClaudeResult } from "./types";

export type JobExecutor = (
  job: Job,
  done: (result: ClaudeResult | null, error: string | null) => void
) => void;

export interface QueueOptions {
  concurrency: number;
  maxQueueSize: number;
  executor: JobExecutor;
  onDrop?: (job: Job) => void;
  onJobComplete?: (job: Job, result: ClaudeResult | null, error: string | null) => void;
}

export class ExecutionQueue {
  private pending: Job[] = [];
  private running = 0;
  private opts: QueueOptions;

  constructor(opts: QueueOptions) {
    this.opts = opts;
  }

  get size(): number {
    return this.pending.length;
  }

  get activeCount(): number {
    return this.running;
  }

  peek(): Job | undefined {
    return this.pending[0];
  }

  enqueue(job: Job): boolean {
    // Deduplication: same trigger + same file → update prompt
    const existingIdx = this.pending.findIndex(
      (j) => j.triggerId === job.triggerId && j.filePath && j.filePath === job.filePath
    );
    if (existingIdx !== -1) {
      this.pending[existingIdx].prompt = job.prompt;
      this.pending[existingIdx].createdAt = job.createdAt;
      return true;
    }

    if (this.pending.length >= this.opts.maxQueueSize) {
      this.opts.onDrop?.(job);
      return false;
    }

    this.pending.push(job);
    this.drain();
    return true;
  }

  clear(): void {
    this.pending = [];
  }

  private drain(): void {
    while (this.running < this.opts.concurrency && this.pending.length > 0) {
      const job = this.pending.shift()!;
      job.status = "running";
      this.running++;

      this.opts.executor(job, (result, error) => {
        this.running--;
        job.status = error ? "failed" : "completed";
        this.opts.onJobComplete?.(job, result, error);
        this.drain();
      });
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/core && pnpm test`
Expected: All tests PASS

- [ ] **Step 5: Update index.ts**

```typescript
export * from "./types";
export * from "./trigger-matcher";
export * from "./template-resolver";
export * from "./claude-runner";
export * from "./queue";
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: implement execution queue with concurrency, dedup, and overflow"
```

---

## Task 7: History Manager

**Files:**
- Create: `packages/core/src/history.ts`
- Create: `packages/core/tests/history.test.ts`

- [ ] **Step 1: Write tests**

```typescript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/core && pnpm test`
Expected: FAIL

- [ ] **Step 3: Implement history.ts**

```typescript
import type { HistoryEntry } from "./types";

export interface HistoryOptions {
  maxEntries: number;
}

export class HistoryManager {
  private entries: HistoryEntry[] = [];
  private opts: HistoryOptions;

  constructor(opts: HistoryOptions) {
    this.opts = opts;
  }

  add(entry: HistoryEntry): void {
    this.entries.push(entry);
    this.prune();
  }

  getAll(): HistoryEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
  }

  serialize(): string {
    return JSON.stringify(this.entries, null, 2);
  }

  static deserialize(json: string, opts: HistoryOptions): HistoryManager {
    const manager = new HistoryManager(opts);
    try {
      manager.entries = JSON.parse(json);
    } catch {
      manager.entries = [];
    }
    manager.prune();
    return manager;
  }

  private prune(): void {
    if (this.entries.length > this.opts.maxEntries) {
      this.entries = this.entries.slice(-this.opts.maxEntries);
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/core && pnpm test`
Expected: All tests PASS

- [ ] **Step 5: Update index.ts, commit**

```bash
git add -A
git commit -m "feat: implement history manager with prune and serialization"
```

---

## Task 8: Scheduler

**Files:**
- Create: `packages/core/src/scheduler.ts`
- Create: `packages/core/tests/scheduler.test.ts`

- [ ] **Step 1: Write tests for cron matching**

```typescript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/core && pnpm test`

- [ ] **Step 3: Implement scheduler.ts**

A minimal cron evaluator (5-field: minute, hour, day-of-month, month, day-of-week):

```typescript
export function shouldRunAt(cron: string, date: Date): boolean {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return false;

  const [minExpr, hourExpr, domExpr, monthExpr, dowExpr] = parts;
  const minute = date.getMinutes();
  const hour = date.getHours();
  const dayOfMonth = date.getDate();
  const month = date.getMonth() + 1;
  const dayOfWeek = date.getDay(); // 0=Sunday

  return (
    matchField(minExpr, minute, 0, 59) &&
    matchField(hourExpr, hour, 0, 23) &&
    matchField(domExpr, dayOfMonth, 1, 31) &&
    matchField(monthExpr, month, 1, 12) &&
    matchField(dowExpr, dayOfWeek, 0, 7)
  );
}

function matchField(expr: string, value: number, _min: number, _max: number): boolean {
  if (expr === "*") return true;

  // Handle step: */N
  if (expr.startsWith("*/")) {
    const step = parseInt(expr.slice(2), 10);
    return value % step === 0;
  }

  // Handle range: A-B
  if (expr.includes("-")) {
    const [start, end] = expr.split("-").map(Number);
    return value >= start && value <= end;
  }

  // Handle list: A,B,C
  if (expr.includes(",")) {
    return expr.split(",").map(Number).includes(value);
  }

  // Exact match
  return parseInt(expr, 10) === value;
}

export class TriggerScheduler {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private onTick: (now: Date) => void;

  constructor(onTick: (now: Date) => void) {
    this.onTick = onTick;
  }

  start(): void {
    // Check every 60 seconds
    this.intervalId = setInterval(() => {
      this.onTick(new Date());
    }, 60_000);
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/core && pnpm test`
Expected: All tests PASS

- [ ] **Step 5: Update index.ts, commit**

```bash
git add -A
git commit -m "feat: implement cron scheduler with 5-field expression matching"
```

---

## Task 9: Plugin Main — Minimal Loadable Plugin

**Files:**
- Create: `packages/obsidian-plugin/src/main.ts`
- Create: `packages/obsidian-plugin/styles.css`

- [ ] **Step 1: Create minimal main.ts that loads in Obsidian**

```typescript
import { Plugin, Notice } from "obsidian";
import type { PluginSettings } from "@obsidian-claude-triggers/core";
import { DEFAULT_SETTINGS } from "@obsidian-claude-triggers/core";

export default class ClaudeTriggersPlugin extends Plugin {
  settings: PluginSettings = { ...DEFAULT_SETTINGS };

  async onload() {
    await this.loadSettings();
    console.log("Claude Triggers: loaded");
    new Notice("Claude Triggers loaded");
  }

  onunload() {
    console.log("Claude Triggers: unloaded");
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}
```

- [ ] **Step 2: Create empty styles.css**

```css
/* Claude Triggers plugin styles */
```

- [ ] **Step 3: Build and verify it compiles**

Run: `cd ~/Code/obsidian-claude-triggers && pnpm install && pnpm build`
Expected: `packages/obsidian-plugin/main.js` created successfully

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: minimal loadable Obsidian plugin skeleton"
```

---

## Task 10: Health Check

**Files:**
- Create: `packages/obsidian-plugin/src/health-check.ts`

- [ ] **Step 1: Implement health-check.ts**

```typescript
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export interface HealthStatus {
  cliFound: boolean;
  cliPath: string;
  cliVersion: string | null;
  authenticated: boolean;
  trayPluginInstalled: boolean;
}

export async function checkClaude(claudePath: string): Promise<{ found: boolean; version: string | null }> {
  try {
    const { stdout } = await execFileAsync(claudePath, ["--version"]);
    return { found: true, version: stdout.trim() };
  } catch {
    return { found: false, version: null };
  }
}

export function checkTrayPlugin(pluginsDir: string): boolean {
  // Check if obsidian-tray directory exists in plugins
  try {
    const fs = require("fs");
    return fs.existsSync(`${pluginsDir}/obsidian-tray`);
  } catch {
    return false;
  }
}

export async function getHealthStatus(
  claudePath: string,
  pluginsDir: string
): Promise<HealthStatus> {
  const claude = await checkClaude(claudePath);
  return {
    cliFound: claude.found,
    cliPath: claudePath,
    cliVersion: claude.version,
    authenticated: claude.found, // if --version works, auth is likely OK
    trayPluginInstalled: checkTrayPlugin(pluginsDir),
  };
}
```

- [ ] **Step 2: Build and verify**

Run: `pnpm build`
Expected: Compiles without errors

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: add health check for claude CLI and tray plugin"
```

---

## Task 11: Event Listener with Debounce

**Files:**
- Create: `packages/obsidian-plugin/src/event-listener.ts`

- [ ] **Step 1: Implement event-listener.ts**

```typescript
import { type TAbstractFile, TFile, Vault } from "obsidian";
import type { VaultEvent } from "@obsidian-claude-triggers/core";

export type EventCallback = (event: VaultEvent) => void;

export class VaultEventListener {
  private debouncers = new Map<string, ReturnType<typeof setTimeout>>();
  private recentCreates = new Map<string, number>(); // filePath → timestamp
  private callback: EventCallback;
  private debounceMs: number;
  private vault: Vault;

  constructor(vault: Vault, callback: EventCallback, defaultDebounceMs: number = 2000) {
    this.vault = vault;
    this.callback = callback;
    this.debounceMs = defaultDebounceMs;
  }

  /** Update debounce per file based on matched trigger. Called by main.ts after trigger matching. */
  setDebounceForFile(filePath: string, debounceMs: number): void {
    // Per-trigger debounce is handled in main.ts by debouncing per trigger+file combo
    // before enqueueing. This listener only handles the default debounce window.
  }

  private toVaultEvent(file: TAbstractFile, type: VaultEvent["type"], oldPath?: string): VaultEvent | null {
    if (!(file instanceof TFile)) return null;
    return {
      type,
      filePath: file.path,
      fileName: file.name,
      folder: file.parent?.path ?? "",
      extension: file.extension ? `.${file.extension}` : "",
      oldPath,
    };
  }

  onFileCreate = (file: TAbstractFile) => {
    const event = this.toVaultEvent(file, "create");
    if (!event) return;
    this.recentCreates.set(event.filePath, Date.now());
    setTimeout(() => this.recentCreates.delete(event.filePath), 500);
    this.callback(event);
  };

  onFileModify = (file: TAbstractFile) => {
    const event = this.toVaultEvent(file, "modify");
    if (!event) return;

    // Suppress modify within 500ms of create for same file
    const createTime = this.recentCreates.get(event.filePath);
    if (createTime && Date.now() - createTime < 500) return;

    // Trailing-edge debounce
    const key = `modify:${event.filePath}`;
    const existing = this.debouncers.get(key);
    if (existing) clearTimeout(existing);

    this.debouncers.set(
      key,
      setTimeout(() => {
        this.debouncers.delete(key);
        this.callback(event);
      }, this.debounceMs)
    );
  };

  onFileDelete = (file: TAbstractFile) => {
    const event = this.toVaultEvent(file, "delete");
    if (event) this.callback(event);
  };

  onFileRename = (file: TAbstractFile, oldPath: string) => {
    const event = this.toVaultEvent(file, "rename", oldPath);
    if (event) this.callback(event);
  };

  destroy(): void {
    for (const timer of this.debouncers.values()) {
      clearTimeout(timer);
    }
    this.debouncers.clear();
    this.recentCreates.clear();
  }
}
```

- [ ] **Step 2: Build and verify**

Run: `pnpm build`
Expected: Compiles

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: add vault event listener with debounce and create-modify suppression"
```

---

## Task 12: Wire Everything in main.ts

**Files:**
- Modify: `packages/obsidian-plugin/src/main.ts`

- [ ] **Step 1: Update main.ts to wire all components**

```typescript
import { Plugin, Notice, TFile } from "obsidian";
import {
  DEFAULT_SETTINGS,
  findMatchingTriggers,
  resolveTemplate,
  runClaude,
  ExecutionQueue,
  HistoryManager,
  TriggerScheduler,
  shouldRunAt,
  type PluginSettings,
  type Trigger,
  type TriggerStore,
  type VaultEvent,
  type TemplateContext,
  type Job,
  type ClaudeResult,
} from "@obsidian-claude-triggers/core";
import { VaultEventListener } from "./event-listener";
import { getHealthStatus } from "./health-check";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

export default class ClaudeTriggersPlugin extends Plugin {
  settings: PluginSettings = { ...DEFAULT_SETTINGS };
  triggers: Trigger[] = [];
  history!: HistoryManager;
  queue!: ExecutionQueue;
  scheduler!: TriggerScheduler;
  eventListener!: VaultEventListener;

  private get triggersPath(): string {
    return path.join(
      (this.app.vault.adapter as any).basePath,
      ".obsidian/plugins/claude-triggers/triggers.json"
    );
  }

  private get historyPath(): string {
    return path.join(
      (this.app.vault.adapter as any).basePath,
      ".obsidian/plugins/claude-triggers/history.json"
    );
  }

  private get vaultPath(): string {
    return (this.app.vault.adapter as any).basePath;
  }

  async onload() {
    await this.loadSettings();
    await this.loadTriggers();
    this.loadHistory();

    this.queue = new ExecutionQueue({
      concurrency: this.settings.defaultConcurrency,
      maxQueueSize: this.settings.maxQueueSize,
      executor: (job, done) => this.executeJob(job, done),
      onDrop: (job) => new Notice(`Queue full — skipped "${job.triggerName}"`),
      onJobComplete: (job, result, error) => this.onJobComplete(job, result, error),
    });

    this.eventListener = new VaultEventListener(
      this.app.vault,
      (event) => this.handleVaultEvent(event)
    );

    // Register vault events after layout is ready to avoid startup create events
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(this.app.vault.on("create", this.eventListener.onFileCreate));
      this.registerEvent(this.app.vault.on("modify", this.eventListener.onFileModify));
      this.registerEvent(this.app.vault.on("delete", this.eventListener.onFileDelete));
      this.registerEvent(this.app.vault.on("rename", this.eventListener.onFileRename));
    });

    // Start scheduler for cron triggers
    this.scheduler = new TriggerScheduler((now) => this.handleScheduleTick(now));
    this.scheduler.start();

    // Health check on startup
    this.checkHealth();

    console.log("Claude Triggers: loaded");
  }

  onunload() {
    this.scheduler?.stop();
    this.eventListener?.destroy();
    this.queue?.clear();
    console.log("Claude Triggers: unloaded");
  }

  private async checkHealth() {
    const pluginsDir = path.join(this.vaultPath, ".obsidian/plugins");
    const status = await getHealthStatus(this.settings.claudePath, pluginsDir);
    if (!status.cliFound) {
      new Notice("Claude Triggers: claude CLI not found. Check plugin settings.", 10000);
    }
  }

  private handleVaultEvent(event: VaultEvent) {
    if (!this.settings.globalEnabled) return;
    const matched = findMatchingTriggers(this.triggers, event);
    for (const trigger of matched) {
      this.enqueueTrigger(trigger, event);
    }
  }

  private handleScheduleTick(now: Date) {
    if (!this.settings.globalEnabled) return;
    for (const trigger of this.triggers) {
      if (!trigger.enabled || trigger.event.type !== "schedule" || !trigger.event.cron) continue;
      if (shouldRunAt(trigger.event.cron, now)) {
        this.enqueueTrigger(trigger);
      }
    }
  }

  private async enqueueTrigger(trigger: Trigger, event?: VaultEvent) {
    const context: TemplateContext = {
      filePath: event?.filePath ?? "",
      fileName: event?.fileName ?? "",
      folder: event?.folder ?? "",
      vaultPath: this.vaultPath,
    };

    // Read file content if template uses {{content}} or {{contentFile}}
    if (trigger.prompt.includes("{{content}}") || trigger.prompt.includes("{{contentFile}}")) {
      if (event?.filePath) {
        try {
          const file = this.app.vault.getAbstractFileByPath(event.filePath);
          if (file instanceof TFile) {
            const content = await this.app.vault.read(file);
            context.content = content;

            if (trigger.prompt.includes("{{contentFile}}")) {
              const tmpFile = path.join(os.tmpdir(), `claude-trigger-${Date.now()}.md`);
              fs.writeFileSync(tmpFile, content);
              context.contentFile = tmpFile;
            }
          }
        } catch (e) {
          console.error("Claude Triggers: failed to read file content", e);
        }
      }
    }

    const resolvedPrompt = resolveTemplate(trigger.prompt, context);
    const timeout = trigger.options.timeoutSeconds ?? this.settings.defaultTimeoutSeconds;

    const job: Job = {
      id: crypto.randomUUID(),
      triggerId: trigger.id,
      triggerName: trigger.name,
      prompt: resolvedPrompt,
      status: "pending",
      vaultPath: this.vaultPath,
      claudeFlags: trigger.options.claudeFlags,
      timeoutSeconds: timeout,
      retryOnFailure: trigger.options.retryOnFailure ?? false,
      resumable: trigger.options.resumable,
      filePath: event?.filePath,
      createdAt: Date.now(),
    };

    this.queue.enqueue(job);
  }

  private executeJob(
    job: Job,
    done: (result: ClaudeResult | null, error: string | null) => void
  ) {
    runClaude({
      claudePath: this.settings.claudePath,
      prompt: job.prompt,
      cwd: job.vaultPath,
      extraFlags: job.claudeFlags,
      timeoutMs: job.timeoutSeconds * 1000,
      onComplete: done,
    });
  }

  private onJobComplete(job: Job, result: ClaudeResult | null, error: string | null) {
    const entry = {
      triggerId: job.triggerId,
      triggerName: job.triggerName,
      sessionId: result?.session_id ?? null,
      timestamp: new Date().toISOString(),
      duration: result?.duration_ms ?? 0,
      status: (error ? (error === "Process timed out" ? "timed_out" : "failed") : "completed") as
        "completed" | "failed" | "timed_out",
      outputPreview: result?.result?.slice(0, 200) ?? null,
      error,
    };

    this.history.add(entry);
    this.saveHistory();

    if (error) {
      new Notice(`Claude Trigger "${job.triggerName}" failed: ${error.slice(0, 100)}`);
    }

    // Retry logic
    if (error && error !== "Process timed out" && job.retryOnFailure) {
      setTimeout(() => {
        const retryJob = { ...job, id: crypto.randomUUID(), retryOnFailure: false, createdAt: Date.now() };
        this.queue.enqueue(retryJob);
      }, 5000);
    }
  }

  async loadTriggers() {
    try {
      const raw = fs.readFileSync(this.triggersPath, "utf-8");
      const store: TriggerStore = JSON.parse(raw);
      this.triggers = store.triggers ?? [];
    } catch {
      this.triggers = [];
    }
  }

  async saveTriggers() {
    const store: TriggerStore = { schemaVersion: 1, triggers: this.triggers };
    const dir = path.dirname(this.triggersPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = this.triggersPath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, this.triggersPath);
  }

  private loadHistory() {
    try {
      const raw = fs.readFileSync(this.historyPath, "utf-8");
      this.history = HistoryManager.deserialize(raw, { maxEntries: 100 });
    } catch {
      this.history = new HistoryManager({ maxEntries: 100 });
    }
  }

  private saveHistory() {
    try {
      const dir = path.dirname(this.historyPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = this.historyPath + ".tmp";
      fs.writeFileSync(tmp, this.history.serialize());
      fs.renameSync(tmp, this.historyPath);
    } catch (e) {
      console.error("Claude Triggers: failed to save history", e);
    }
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}
```

- [ ] **Step 2: Build and verify**

Run: `pnpm build`
Expected: Compiles successfully

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: wire all core components into plugin lifecycle"
```

---

## Task 13: Settings UI — General Tab

**Files:**
- Create: `packages/obsidian-plugin/src/settings-tab.ts`
- Modify: `packages/obsidian-plugin/src/main.ts` (add setting tab registration)

- [ ] **Step 1: Create settings-tab.ts with General tab**

```typescript
import { PluginSettingTab, Setting, App } from "obsidian";
import type ClaudeTriggersPlugin from "./main";

export class ClaudeTriggersSettingTab extends PluginSettingTab {
  plugin: ClaudeTriggersPlugin;

  constructor(app: App, plugin: ClaudeTriggersPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Claude Triggers" });

    // Global enable toggle
    new Setting(containerEl)
      .setName("Enable triggers")
      .setDesc("Master switch for all trigger processing")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.globalEnabled).onChange(async (value) => {
          this.plugin.settings.globalEnabled = value;
          await this.plugin.saveSettings();
        })
      );

    // Claude CLI path
    new Setting(containerEl)
      .setName("Claude CLI path")
      .setDesc("Path to the claude executable (auto-detected)")
      .addText((text) =>
        text
          .setPlaceholder("claude")
          .setValue(this.plugin.settings.claudePath)
          .onChange(async (value) => {
            this.plugin.settings.claudePath = value || "claude";
            await this.plugin.saveSettings();
          })
      );

    // Concurrency
    new Setting(containerEl)
      .setName("Default concurrency")
      .setDesc("Max parallel Claude sessions (1-3)")
      .addDropdown((dd) =>
        dd
          .addOption("1", "1")
          .addOption("2", "2")
          .addOption("3", "3")
          .setValue(String(this.plugin.settings.defaultConcurrency))
          .onChange(async (value) => {
            this.plugin.settings.defaultConcurrency = parseInt(value, 10);
            await this.plugin.saveSettings();
          })
      );

    // Default timeout
    new Setting(containerEl)
      .setName("Default timeout (seconds)")
      .setDesc("Per-trigger timeout if not specified (10-600)")
      .addText((text) =>
        text
          .setPlaceholder("60")
          .setValue(String(this.plugin.settings.defaultTimeoutSeconds))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (n >= 10 && n <= 600) {
              this.plugin.settings.defaultTimeoutSeconds = n;
              await this.plugin.saveSettings();
            }
          })
      );

    // Max queue size
    new Setting(containerEl)
      .setName("Max queue size")
      .setDesc("Jobs dropped when queue exceeds this (1-100)")
      .addText((text) =>
        text
          .setPlaceholder("20")
          .setValue(String(this.plugin.settings.maxQueueSize))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (n >= 1 && n <= 100) {
              this.plugin.settings.maxQueueSize = n;
              await this.plugin.saveSettings();
            }
          })
      );
  }
}
```

- [ ] **Step 2: Register settings tab in main.ts onload()**

Add after `await this.loadSettings()`:
```typescript
this.addSettingTab(new ClaudeTriggersSettingTab(this.app, this));
```

Add import:
```typescript
import { ClaudeTriggersSettingTab } from "./settings-tab";
```

- [ ] **Step 3: Build and verify**

Run: `pnpm build`
Expected: Compiles

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: add settings UI with General tab"
```

---

## Task 14: Trigger Editor Modal

**Files:**
- Create: `packages/obsidian-plugin/src/trigger-editor.ts`

- [ ] **Step 1: Implement trigger editor modal**

```typescript
import { Modal, Setting, App } from "obsidian";
import type { Trigger, TriggerEventType } from "@obsidian-claude-triggers/core";

export class TriggerEditorModal extends Modal {
  private trigger: Trigger;
  private onSave: (trigger: Trigger) => void;
  private isNew: boolean;

  constructor(app: App, trigger: Trigger | null, onSave: (trigger: Trigger) => void) {
    super(app);
    this.isNew = !trigger;
    this.trigger = trigger
      ? { ...trigger, event: { ...trigger.event, filters: { ...trigger.event.filters } }, options: { ...trigger.options } }
      : {
          id: crypto.randomUUID(),
          name: "",
          enabled: true,
          event: { type: "create", filters: {} },
          prompt: "",
          options: {
            timeoutSeconds: 60,
            debounceMs: 2000,
            workingDirectory: "vault" as const,
            resumable: false,
          },
        };
    this.onSave = onSave;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.isNew ? "New Trigger" : "Edit Trigger" });

    new Setting(contentEl).setName("Name").addText((text) =>
      text.setValue(this.trigger.name).onChange((v) => (this.trigger.name = v))
    );

    new Setting(contentEl).setName("Event type").addDropdown((dd) =>
      dd
        .addOption("create", "File created")
        .addOption("modify", "File modified")
        .addOption("rename", "File renamed")
        .addOption("delete", "File deleted")
        .addOption("schedule", "Cron schedule")
        .setValue(this.trigger.event.type)
        .onChange((v) => {
          this.trigger.event.type = v as TriggerEventType;
          this.onOpen(); // re-render
        })
    );

    if (this.trigger.event.type === "schedule") {
      new Setting(contentEl)
        .setName("Cron expression")
        .setDesc("5-field cron (e.g. 0 9 * * *)")
        .addText((text) =>
          text.setValue(this.trigger.event.cron ?? "").onChange((v) => (this.trigger.event.cron = v))
        );
    } else {
      new Setting(contentEl)
        .setName("Folders (comma-separated)")
        .setDesc("Only trigger in these folders (leave empty for all)")
        .addText((text) =>
          text
            .setValue(this.trigger.event.filters.folders?.join(", ") ?? "")
            .onChange((v) => {
              this.trigger.event.filters.folders = v ? v.split(",").map((s) => s.trim()) : undefined;
            })
        );

      new Setting(contentEl)
        .setName("Extensions (comma-separated)")
        .setDesc("e.g. .md, .canvas")
        .addText((text) =>
          text
            .setValue(this.trigger.event.filters.extensions?.join(", ") ?? "")
            .onChange((v) => {
              this.trigger.event.filters.extensions = v ? v.split(",").map((s) => s.trim()) : undefined;
            })
        );

      new Setting(contentEl)
        .setName("File name pattern (regex)")
        .addText((text) =>
          text
            .setValue(this.trigger.event.filters.namePattern ?? "")
            .onChange((v) => (this.trigger.event.filters.namePattern = v || null))
        );
    }

    new Setting(contentEl)
      .setName("Prompt")
      .setDesc("Use {{filePath}}, {{fileName}}, {{folder}}, {{vaultPath}}, {{content}}, {{contentFile}}")
      .addTextArea((ta) =>
        ta
          .setValue(this.trigger.prompt)
          .onChange((v) => (this.trigger.prompt = v))
      ).then((setting) => {
        const ta = setting.controlEl.querySelector("textarea");
        if (ta) { ta.rows = 8; ta.style.width = "100%"; }
      });

    new Setting(contentEl)
      .setName("Timeout (seconds)")
      .addText((text) =>
        text
          .setValue(String(this.trigger.options.timeoutSeconds))
          .onChange((v) => (this.trigger.options.timeoutSeconds = parseInt(v, 10) || 60))
      );

    new Setting(contentEl)
      .setName("Resumable")
      .setDesc("Store session ID for later resumption")
      .addToggle((toggle) =>
        toggle.setValue(this.trigger.options.resumable).onChange((v) => (this.trigger.options.resumable = v))
      );

    new Setting(contentEl)
      .addButton((btn) =>
        btn.setButtonText("Save").setCta().onClick(() => {
          this.onSave(this.trigger);
          this.close();
        })
      )
      .addButton((btn) =>
        btn.setButtonText("Cancel").onClick(() => this.close())
      );
  }

  onClose() {
    this.contentEl.empty();
  }
}
```

- [ ] **Step 2: Build and verify**

Run: `pnpm build`
Expected: Compiles

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: add trigger editor modal"
```

---

## Task 15: Settings UI — Triggers Tab, History Tab, Status Tab

**Files:**
- Modify: `packages/obsidian-plugin/src/settings-tab.ts`

- [ ] **Step 1: Add Triggers section to settings-tab.ts**

After the General settings, add trigger list with add/edit/delete/toggle and the trigger editor modal. Add History section with execution list and status badges. Add Status section showing health check results.

This is a larger task — implement the remaining three sections in `settings-tab.ts`:
- Triggers: list triggers with toggle switches, add/edit/delete buttons using `TriggerEditorModal`
- History: render `this.plugin.history.getAll()` with status badges
- Status: call `getHealthStatus()` and display results

(Full code is straightforward Obsidian Setting API calls following the same patterns as the General tab. The trigger list iterates `this.plugin.triggers` and renders each with a toggle + edit + delete button. History iterates entries. Status calls health check.)

- [ ] **Step 2: Build and verify**

Run: `pnpm build`
Expected: Compiles

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: add Triggers, History, and Status tabs to settings"
```

---

## Task 16: Setup Scripts

**Files:**
- Create: `setup/install.sh`
- Create: `setup/uninstall.sh`
- Create: `setup/preflight-check.sh`
- Create: `setup/com.obsidian-claude-triggers.plist`

- [ ] **Step 1: Create preflight-check.sh**

```bash
#!/bin/bash
set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'

pass() { echo -e "${GREEN}✓${NC} $1"; }
fail() { echo -e "${RED}✗${NC} $1"; }

# macOS
if [[ "$(uname)" == "Darwin" ]]; then
  pass "macOS $(sw_vers -productVersion)"
else
  fail "Not macOS ($(uname))"
fi

# Node.js
if command -v node &>/dev/null; then
  pass "Node.js $(node --version)"
else
  fail "Node.js not found"
fi

# pnpm
if command -v pnpm &>/dev/null; then
  pass "pnpm $(pnpm --version)"
else
  fail "pnpm not found (npm install -g pnpm)"
fi

# Claude CLI
if command -v claude &>/dev/null; then
  pass "claude $(claude --version 2>/dev/null | head -1)"
else
  fail "claude CLI not found"
fi

# Obsidian
if ls /Applications/Obsidian.app &>/dev/null; then
  pass "Obsidian installed"
else
  fail "Obsidian not found in /Applications"
fi

# Vault detection
OBSIDIAN_CONFIG="$HOME/Library/Application Support/obsidian/obsidian.json"
if [[ -f "$OBSIDIAN_CONFIG" ]]; then
  VAULT_PATH=$(python3 -c "import json; d=json.load(open('$OBSIDIAN_CONFIG')); v=list(d.get('vaults',{}).values()); print(v[0]['path'] if v else '')" 2>/dev/null)
  if [[ -n "$VAULT_PATH" ]]; then
    pass "Vault: $VAULT_PATH"
  else
    fail "No vault found in Obsidian config"
  fi
else
  fail "Obsidian config not found"
fi

# Tray plugin
if [[ -n "${VAULT_PATH:-}" ]] && [[ -d "$VAULT_PATH/.obsidian/plugins/obsidian-tray" ]]; then
  pass "Tray plugin installed"
else
  fail "Tray plugin not installed (optional)"
fi
```

- [ ] **Step 2: Create install.sh**

```bash
#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "=== Obsidian Claude Triggers — Install ==="
echo ""

# Run preflight
bash "$SCRIPT_DIR/preflight-check.sh"
echo ""

# Detect vault
OBSIDIAN_CONFIG="$HOME/Library/Application Support/obsidian/obsidian.json"
VAULT_PATH=$(python3 -c "import json; d=json.load(open('$OBSIDIAN_CONFIG')); v=list(d.get('vaults',{}).values()); print(v[0]['path'] if v else '')" 2>/dev/null)

if [[ -z "$VAULT_PATH" ]]; then
  echo "Could not auto-detect vault. Enter vault path:"
  read -r VAULT_PATH
fi

echo "Using vault: $VAULT_PATH"

# Build
echo "Building..."
cd "$PROJECT_DIR"
pnpm install
pnpm build

# Symlink into vault
PLUGIN_DIR="$VAULT_PATH/.obsidian/plugins/claude-triggers"
if [[ -L "$PLUGIN_DIR" ]]; then
  echo "Symlink already exists, updating..."
  rm "$PLUGIN_DIR"
elif [[ -d "$PLUGIN_DIR" ]]; then
  echo "Plugin directory exists (not a symlink). Backing up..."
  mv "$PLUGIN_DIR" "${PLUGIN_DIR}.bak"
fi

ln -s "$PROJECT_DIR/packages/obsidian-plugin" "$PLUGIN_DIR"
echo "Symlinked: $PLUGIN_DIR → $PROJECT_DIR/packages/obsidian-plugin"

# Launch at login
echo ""
read -p "Enable launch Obsidian at login? (y/n) " -n 1 -r
echo ""
if [[ $REPLY =~ ^[Yy]$ ]]; then
  PLIST="$HOME/Library/LaunchAgents/com.obsidian-claude-triggers.plist"
  cp "$SCRIPT_DIR/com.obsidian-claude-triggers.plist" "$PLIST"
  launchctl load "$PLIST" 2>/dev/null || true
  echo "Launch agent installed: $PLIST"
fi

echo ""
echo "Done! Enable the plugin in Obsidian: Settings → Community Plugins → Claude Triggers"
```

- [ ] **Step 3: Create uninstall.sh**

```bash
#!/bin/bash
set -euo pipefail

echo "=== Obsidian Claude Triggers — Uninstall ==="

# Remove launch agent
PLIST="$HOME/Library/LaunchAgents/com.obsidian-claude-triggers.plist"
if [[ -f "$PLIST" ]]; then
  launchctl unload "$PLIST" 2>/dev/null || true
  rm "$PLIST"
  echo "Removed launch agent"
fi

# Detect vault and remove symlink
OBSIDIAN_CONFIG="$HOME/Library/Application Support/obsidian/obsidian.json"
VAULT_PATH=$(python3 -c "import json; d=json.load(open('$OBSIDIAN_CONFIG')); v=list(d.get('vaults',{}).values()); print(v[0]['path'] if v else '')" 2>/dev/null)

if [[ -n "$VAULT_PATH" ]]; then
  PLUGIN_DIR="$VAULT_PATH/.obsidian/plugins/claude-triggers"
  if [[ -L "$PLUGIN_DIR" ]]; then
    rm "$PLUGIN_DIR"
    echo "Removed symlink: $PLUGIN_DIR"
  fi
fi

echo "Done! Trigger configs in .obsidian/plugins/ are preserved."
```

- [ ] **Step 4: Create launchd plist**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.obsidian-claude-triggers</string>
    <key>ProgramArguments</key>
    <array>
        <string>open</string>
        <string>-a</string>
        <string>Obsidian</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <false/>
</dict>
</plist>
```

- [ ] **Step 5: Make scripts executable and commit**

```bash
chmod +x setup/install.sh setup/uninstall.sh setup/preflight-check.sh
git add -A
git commit -m "feat: add setup scripts (install, uninstall, preflight, launchd)"
```

---

## Task 17: End-to-End Manual Test

- [ ] **Step 1: Run install script**

Run: `cd ~/Code/obsidian-claude-triggers && bash setup/install.sh`
Expected: Build succeeds, symlink created in vault

- [ ] **Step 2: Enable plugin in Obsidian**

Open Obsidian → Settings → Community Plugins → Enable "Claude Triggers"
Expected: "Claude Triggers loaded" notice appears

- [ ] **Step 3: Create a test trigger via Settings**

Open Settings → Claude Triggers → Add trigger:
- Name: "Test inbox"
- Event: create
- Folders: _inbox
- Extensions: .md
- Prompt: "Read {{filePath}} and reply with a one-sentence summary."
- Timeout: 30s

- [ ] **Step 4: Create a test file in _inbox**

Create `_inbox/test-trigger.md` with some content.
Expected: Check console logs — trigger fires, claude spawns, result logged to history

- [ ] **Step 5: Verify history**

Open Settings → Claude Triggers → History tab
Expected: Entry with status "completed", session ID, output preview

- [ ] **Step 6: Commit any fixes**

```bash
git add -A
git commit -m "fix: address issues found during manual testing"
```

# Obsidian Claude Triggers — Design Spec

**Date:** 2026-03-25
**Status:** Draft
**Project:** `~/Code/obsidian-claude-triggers/`

## Overview

An Obsidian plugin that triggers Claude Code CLI sessions in response to vault events (file created, modified, renamed, deleted) and cron schedules. Users configure triggers with custom prompts, folder/file filters, and per-trigger options. Claude runs with the user's existing subscription, inheriting their CLAUDE.md, skills, MCP servers, memory, and plugins.

## Goals

- **Event-driven AI automation** — React to vault changes with configurable Claude prompts
- **Full Claude Code environment** — Leverage existing auth, skills, subagents, and project config
- **Configurable per-trigger** — Custom prompts, filters, timeouts, and output behavior
- **Always-on availability** — Obsidian runs hidden via Tray plugin + launch at login
- **Future-proof** — Core logic decoupled from Obsidian for eventual remote/headless execution

## Non-Goals (v1)

- Remote/headless execution (noted for v2 — obsidian-headless, Claude remote-env, or CCR triggers)
- Anthropic API direct integration (v1 uses CLI only)
- Mobile support
- Multi-vault support (single vault per installation)

## Architecture

```
┌─────────────────────────────────────────────┐
│              Obsidian Plugin                 │
│                                             │
│  ┌──────────┐  ┌──────────┐  ┌───────────┐ │
│  │ Event    │  │ Trigger  │  │ Settings  │ │
│  │ Listener │→ │ Matcher  │← │ Tab UI    │ │
│  └──────────┘  └──────────┘  └───────────┘ │
│                     ↓                       │
│              ┌──────────┐                   │
│              │ Execution│                   │
│              │ Queue    │                   │
│              └────┬─────┘                   │
│                   ↓                         │
│           claude -p "prompt"                │
│           (child process, CWD=vault)        │
└─────────────────────────────────────────────┘
```

### Components

1. **Event Listener** — Subscribes to Obsidian vault events (`vault.on('create' | 'modify' | 'rename' | 'delete')`) and runs a scheduler for cron-based triggers.

2. **Trigger Matcher** — Evaluates whether an event matches any configured trigger based on event type, folder filters, extension filters, and name patterns. All filters are AND-combined.

3. **Execution Queue** — Manages Claude CLI child processes with configurable concurrency (default: 1, max: 3), max queue size (default: 20), and per-trigger timeouts.

4. **Settings Tab** — Obsidian settings UI with four tabs: General, Triggers, History, Status.

## Availability Strategy (v1: Local Always-On)

```
┌─ macOS Login ─────────────────────────────────────┐
│                                                    │
│  launchd (Launch Agent)                            │
│    └─ Ensures Obsidian is running                  │
│                                                    │
│  Obsidian (Tray plugin → hidden in menubar)        │
│    └─ claude-triggers plugin                       │
│         └─ spawns: claude -p "..." --cwd <vault>   │
│                                                    │
│  Claude Code CLI (authenticated via existing sub)  │
│    └─ inherits: CLAUDE.md, skills, MCP, memory     │
└────────────────────────────────────────────────────┘
```

**Prerequisites (validated by plugin on startup):**
- `claude` CLI in PATH and authenticated
- Obsidian Tray plugin installed (recommended, warned if missing)
- Launch at login enabled (optional, plugin can set this up)

### Future: Remote Execution (v2, out of scope)

Noted for later exploration:
- **Self-hosted:** `obsidian-headless` on VPS/NAS, vault synced via Obsidian Sync
- **Anthropic cloud:** Claude Code Remote Triggers (CCR) with vault as git repo
- **Claude remote-env:** Potential CLI-native remote execution

Core trigger logic is decoupled from Obsidian to enable these paths — same `triggers.json` schema consumed by either the plugin or a future standalone runner.

## Constraints & Assumptions

- **macOS only** for v1 (launchd, Tray plugin are macOS-specific)
- **Obsidian 1.12+** required (CLI support)
- **Claude Code CLI** must be installed and authenticated
- **Node.js 22+** for build tooling
- **Schema version:** `triggers.json` includes `"schemaVersion": 1` for future migrations

## Trigger Configuration Schema

Triggers stored in `.obsidian/plugins/claude-triggers/triggers.json` with a top-level `schemaVersion` field.

```json
{
  "id": "uuid",
  "name": "Summarize inbox notes",
  "enabled": true,
  "event": {
    "type": "create",
    "filters": {
      "folders": ["_inbox"],
      "extensions": [".md"],
      "namePattern": null
    }
  },
  "prompt": "Read the note at {{filePath}} and add a YAML frontmatter summary, suggested tags based on my existing tags, and wikilinks to related notes in my vault.",
  "options": {
    "timeoutSeconds": 120,
    "debounceMs": 2000,
    "workingDirectory": "vault",
    "claudeFlags": ["--allowedTools", "Read,Write,Edit,Glob,Grep"],
    "resumable": true
  }
}
```

### Event Types

| Type | Source | Notes |
|---|---|---|
| `create` | `vault.on('create')` | New file appears |
| `modify` | `vault.on('modify')` | File content changes (debounced) |
| `rename` | `vault.on('rename')` | File moved or renamed |
| `delete` | `vault.on('delete')` | File removed |
| `schedule` | cron expression | e.g. `"0 9 * * *"` for daily 09:00 |

### Template Variables

Available in prompt strings:

| Variable | Value |
|---|---|
| `{{filePath}}` | Vault-relative path |
| `{{fileName}}` | File name only |
| `{{folder}}` | Parent folder |
| `{{vaultPath}}` | Absolute vault root |
| `{{content}}` | File contents at trigger time (see Content Handling below) |
| `{{contentFile}}` | Path to temp file with contents (use when content is large) |

### Schedule Trigger Example

```json
{
  "id": "uuid",
  "name": "Daily note summary",
  "enabled": true,
  "event": {
    "type": "schedule",
    "cron": "0 9 * * *",
    "filters": {}
  },
  "prompt": "Read today's daily note and create a summary with action items.",
  "options": {
    "timeoutSeconds": 180,
    "resumable": false
  }
}
```

For `schedule` triggers, `filters` are ignored — the prompt defines what to act on. `cron` field is required and only valid when `type` is `schedule`.

### Filters

All optional, AND-combined:
- `folders` — Only trigger in these folders (recursive)
- `extensions` — File types (`.md`, `.canvas`, etc.)
- `namePattern` — Regex on filename

### Template Variables — Content Handling

Two options for file content in prompts:
- `{{content}}` — Inlines file contents directly. Safe for small files (<10KB). Content is shell-escaped.
- `{{contentFile}}` — Writes contents to a temp file, resolves to the temp path. Use for large files or when shell escaping is a concern. Temp file cleaned up after execution.

For prompts using neither, no file I/O occurs. The 500ms create-modify suppression window is independent of per-trigger `debounceMs`.

## Execution Queue

```
Event fires → Trigger matches → Job added to queue
                                       ↓
                              ┌─────────────────┐
                              │ Queue (FIFO)     │
                              │ concurrency: 1   │
                              │ max queued: 20   │
                              ├─────────────────┤
                              │ Job lifecycle:   │
                              │ pending →        │
                              │ running →        │
                              │ completed/failed │
                              └─────────────────┘
```

### Job Execution Flow

1. Resolve template variables (`{{filePath}}`, `{{contentFile}}`, etc.)
2. Spawn `claude -p "<resolved prompt>" --output-format json --cwd <vault_path>` with per-trigger flags
3. Parse JSON response — extract `result`, `session_id`, `is_error`, `duration_ms`
4. Log result to execution history
5. Clean up temp files (if `{{contentFile}}` was used)
6. Dequeue next job

### Session ID Capture

The CLI's `--output-format json` flag returns structured JSON including `session_id`. Validated empirically:
```json
{
  "type": "result",
  "subtype": "success",
  "is_error": false,
  "session_id": "2a3a9736-65dd-441e-90b6-3b0191473854",
  "result": "...",
  "duration_ms": 3421
}
```
This is the mechanism for resume support via `claude --resume <session_id>`.

### Queue Settings (global defaults, overridable per trigger)

| Setting | Default | Range |
|---|---|---|
| `concurrency` | 1 | 1-3 |
| `maxQueueSize` | 20 | 1-100 |
| `timeoutSeconds` | 60 | 10-600 |
| `retryOnFailure` | false | — |

### Execution History

Stored in `.obsidian/plugins/claude-triggers/history.json`. Last 100 entries.

```json
{
  "triggerId": "uuid",
  "triggerName": "Summarize inbox notes",
  "sessionId": "abc123-from-claude",
  "timestamp": "2026-03-25T14:30:00Z",
  "duration": 12400,
  "status": "completed",
  "outputPreview": "Added frontmatter and 3 tags...",
  "error": null
}
```

Session ID enables resuming via `claude --resume <session_id>`.

## Error Handling

### Process Lifecycle
- **Timeout:** `SIGTERM` sent at timeout, `SIGKILL` after 5s grace period if still running
- **Non-zero exit:** Job marked as `failed`, stderr captured in history entry's `error` field
- **CLI not found at runtime:** Job fails immediately, notification shown, queue paused until health check passes

### Queue Overflow
- When `maxQueueSize` is reached, new jobs are **dropped with a notification** ("Queue full — skipped trigger 'X' for file 'Y'")
- Obsidian notice (toast) shown for dropped jobs so the user is aware

### Debounce Behavior
- **Trailing-edge debounce** — timer resets on each event, fires once after silence
- **Deduplication:** If a job for the same trigger + same file is already in the queue (pending), the queued job's template variables are re-resolved with latest content instead of adding a duplicate
- **Obsidian quirk mitigation:** `modify` events within 500ms of a `create` event for the same file are suppressed (Obsidian fires both on new file creation)

### Retry
- When `retryOnFailure` is enabled: 1 retry after 5s delay
- Template variables are re-resolved on retry (file content may have changed)
- Retry inherits the same timeout as the original attempt

### Notifications
- **Job failed:** Obsidian notice with trigger name and error summary
- **Queue full:** Obsidian notice listing dropped trigger
- **CLI unavailable:** Persistent notice until resolved

### History File Safety
- Write to temp file, then atomic rename (prevents corruption on crash)
- Pruned to 100 entries on each write (oldest dropped)

## Settings UI

Four tabs in the Obsidian settings panel:

### 1. General
- Claude CLI path (auto-detected, overridable)
- Default concurrency (1-3)
- Default timeout
- Max queue size
- Enable/disable all triggers globally

### 2. Triggers
- List of configured triggers with toggle switches
- Add/edit/delete triggers
- Each trigger form: name, event type, filters, prompt textarea, per-trigger timeout, resumable flag
- "Test" button — runs trigger once on a selected file

### 3. History
- Scrollable list of recent executions
- Status badges (success/failed/timed out)
- Click to expand: full output, session ID, "Resume" button
- Clear history button

### 4. Status
- CLI health check (found/version/authenticated)
- Queue status (idle/running/N queued)
- Tray plugin detected yes/no
- Launch at login status

## Project Structure

```
~/Code/obsidian-claude-triggers/
├── packages/
│   ├── core/                          ← Pure TS, no Obsidian deps
│   │   ├── src/
│   │   │   ├── types.ts               ← Trigger, Job, Event types
│   │   │   ├── trigger-matcher.ts     ← Event → trigger matching logic
│   │   │   ├── template-resolver.ts   ← {{variable}} interpolation
│   │   │   ├── queue.ts               ← Execution queue with concurrency
│   │   │   ├── claude-runner.ts       ← CLI spawning, session ID capture
│   │   │   ├── history.ts             ← Execution log read/write
│   │   │   └── scheduler.ts           ← Cron expression evaluation
│   │   ├── tests/
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── obsidian-plugin/               ← Obsidian-specific wrapper
│       ├── src/
│       │   ├── main.ts                ← Plugin lifecycle, event wiring
│       │   ├── event-listener.ts      ← vault.on() → core trigger matcher
│       │   ├── settings-tab.ts        ← Settings UI (General/Triggers/History/Status)
│       │   ├── trigger-editor.ts      ← Add/edit trigger modal
│       │   ├── history-view.ts        ← Execution history display
│       │   └── health-check.ts        ← CLI detection, tray plugin check
│       ├── styles.css
│       ├── manifest.json
│       ├── package.json
│       └── tsconfig.json
├── setup/
│   ├── install.sh                     ← One-shot setup script
│   ├── uninstall.sh                   ← Clean removal
│   ├── com.obsidian-claude-triggers.plist  ← launchd template
│   └── preflight-check.sh             ← Environment validation
├── docs/
│   └── superpowers/
│       └── specs/
├── pnpm-workspace.yaml
├── package.json                        ← Monorepo root
├── tsconfig.base.json
└── .gitignore
```

### Build

- **Monorepo:** pnpm workspaces
- **Core:** TypeScript compiled to CommonJS (Obsidian uses CommonJS module system). Bundled into the plugin by esbuild — not a separate runtime dependency.
- **Plugin:** Built with esbuild → single `main.js` bundle (includes core) + `manifest.json` + `styles.css`
- **Dev:** `pnpm dev` watches both packages, symlinks output into vault's `.obsidian/plugins/claude-triggers/`

### Testing

- **Core:** Unit tests with vitest (pure logic, no Obsidian mocking)
- **Plugin:** Manual testing in vault + e2e smoke tests later

## Setup & Installation

### `install.sh`

1. **Preflight checks** — macOS version, Node.js, `claude` CLI in PATH and authenticated, Obsidian installed, vault path detected/provided, pnpm available
2. **Build** — `pnpm install && pnpm build`
3. **Symlink into vault** — Creates `.obsidian/plugins/claude-triggers/` → symlink to build output (live updates during dev)
4. **Launch at login (optional)** — Copies launchd plist to `~/Library/LaunchAgents/`, loads it
5. **Tray plugin check** — Recommends installation if not found

### `preflight-check.sh`

Standalone validation:
```
$ ./setup/preflight-check.sh
✓ macOS 15.4
✓ Node.js 22.1.0
✓ claude 1.0.x (authenticated)
✓ Obsidian 1.12.7
✓ Vault: /Users/marten/.../AdeAnima
✗ Tray plugin not installed (optional)
```

### `uninstall.sh`

- Removes symlink from vault
- Unloads and removes launchd plist
- Leaves trigger configs intact

### First Run

On first load inside Obsidian, if no triggers exist:
- Shows welcome modal with "Create your first trigger" wizard
- Runs health check automatically
- Surfaces any issues in Status tab

# Claude Triggers for Obsidian

An Obsidian plugin that triggers [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI sessions in response to vault events and cron schedules.

## Features

- **Event-driven triggers** — React to file create, modify, rename, and delete events with configurable Claude prompts
- **Cron scheduling** — Run Claude on a schedule using standard cron expressions
- **Smart filtering** — Filter triggers by folder, file extension, and name patterns (regex)
- **Template variables** — Use `{{filePath}}`, `{{fileName}}`, `{{content}}`, and more in prompts
- **Execution queue** — Configurable concurrency, queue limits, and per-trigger timeouts
- **Full Claude Code environment** — Leverages your existing auth, CLAUDE.md, skills, MCP servers, and plugins

## Requirements

- [Obsidian](https://obsidian.md/) v1.12.0+
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) installed and authenticated
- Node.js 18+
- macOS (desktop only)

## Installation

### From source

```bash
git clone https://github.com/mwestphal/obsidian-claude-triggers.git
cd obsidian-claude-triggers
pnpm install
pnpm build
```

Then copy `packages/obsidian-plugin/main.js`, `packages/obsidian-plugin/manifest.json`, and `packages/obsidian-plugin/styles.css` to your vault's `.obsidian/plugins/claude-triggers/` directory.

### Setup scripts

```bash
# Check prerequisites
bash setup/preflight-check.sh

# Install plugin to your vault
bash setup/install.sh

# Optional: configure launchd for always-on operation
# See setup/com.obsidian-claude-triggers.plist
```

## Usage

1. Open **Settings > Claude Triggers**
2. Configure the path to the Claude CLI (defaults to `claude`)
3. Create a trigger:
   - Choose an event type (create, modify, rename, delete, schedule)
   - Set folder/extension/name filters
   - Write a prompt template using `{{variables}}`
   - Configure timeout and concurrency options
4. Enable the trigger

### Template variables

| Variable | Description |
|----------|-------------|
| `{{filePath}}` | Vault-relative file path |
| `{{fileName}}` | File name with extension |
| `{{content}}` | File content (read at trigger time) |
| `{{contentFile}}` | Temp file path containing file content |
| `{{oldPath}}` | Previous path (rename events only) |
| `{{vaultPath}}` | Absolute path to the vault |

### Example triggers

**Auto-summarize new notes:**
- Event: `create`
- Folder: `inbox/`
- Prompt: `Summarize the note at {{filePath}} and add a TL;DR section at the top.`

**Scheduled daily review:**
- Event: `schedule`
- Cron: `0 9 * * *`
- Prompt: `Review all files modified yesterday in the journal/ folder and create a daily summary.`

## Always-on operation

For triggers to fire reliably (especially cron schedules), Obsidian needs to be running continuously. The recommended setup:

1. Install the [Obsidian Tray](https://github.com/dragonwocky/obsidian-tray) community plugin — it minimizes Obsidian to the system tray instead of quitting on window close
2. Configure Obsidian to launch at login (System Settings > General > Login Items)
3. Optionally use the included launchd plist for macOS service management:
   ```bash
   cp setup/com.obsidian-claude-triggers.plist ~/Library/LaunchAgents/
   launchctl load ~/Library/LaunchAgents/com.obsidian-claude-triggers.plist
   ```

## Development

```bash
pnpm install
pnpm dev       # Watch mode
pnpm test      # Run tests
pnpm lint      # Type-check and lint
pnpm build     # Production build
```

### Project structure

```
packages/
  core/              # Platform-agnostic logic (trigger matching, queue, scheduler, CLI runner)
  obsidian-plugin/   # Obsidian plugin wrapper (UI, event binding, lifecycle)
setup/               # Installation and launchd scripts
```

## License

MIT

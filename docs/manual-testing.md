# Manual Testing Checklist

## Prerequisites

- [ ] Claude Code CLI installed and authenticated (`claude --version`)
- [ ] Obsidian v1.12.0+ running
- [ ] Plugin built (`pnpm build`)

## 1. Install plugin into vault

```bash
VAULT="$HOME/path/to/your/vault"
mkdir -p "$VAULT/.obsidian/plugins/claude-triggers"
cp packages/obsidian-plugin/main.js "$VAULT/.obsidian/plugins/claude-triggers/"
cp packages/obsidian-plugin/manifest.json "$VAULT/.obsidian/plugins/claude-triggers/"
cp packages/obsidian-plugin/styles.css "$VAULT/.obsidian/plugins/claude-triggers/"
```

- [ ] Plugin directory created and files copied

## 2. Enable plugin

- [ ] Open Obsidian → Settings → Community plugins
- [ ] Toggle "Restricted mode" off (if needed)
- [ ] Find **Claude Triggers** in the installed list
- [ ] Enable it
- [ ] Welcome modal appears (first time only, when no triggers exist)

## 3. Settings tab

Open Settings → Claude Triggers and verify each section:

### Configuration

- [ ] "Enable triggers" toggle renders and toggles
- [ ] "Claude CLI path" text field shows `claude` (or detected path)
- [ ] "Default concurrency" dropdown shows 1/2/3 options
- [ ] "Default timeout" field accepts values 10–600
- [ ] "Max queue size" field accepts values 1–100

### Status

- [ ] "CLI found" row shows path and version
- [ ] "Authenticated" row shows Yes/No
- [ ] "Tray plugin" row shows Installed / Not installed
- [ ] "Queue" row shows `0 running, 0 pending`

### History

- [ ] Shows "No execution history yet." when empty

## 4. Create a file-event trigger

- [ ] Click **+ New trigger**
- [ ] Set name: `test-echo`
- [ ] Set event type: File created
- [ ] Set folders: `test-triggers/`
- [ ] Set prompt: `echo "Triggered by {{fileName}} in {{folder}}"`
- [ ] Set timeout: 30
- [ ] Click **Save**
- [ ] Trigger appears in the Triggers list with toggle and Edit/Delete buttons

## 5. Fire the trigger

- [ ] Create folder `test-triggers/` in vault
- [ ] Create a new note inside it (e.g. `test-triggers/hello.md`)
- [ ] Notification appears with Claude output (or error)
- [ ] History tab shows the execution entry with status badge
- [ ] Entry shows timestamp, duration, and output preview

## 6. Test trigger editing

- [ ] Click **Edit** on the `test-echo` trigger
- [ ] Change the prompt text
- [ ] Click **Save**
- [ ] Verify the trigger list updates

## 7. Test trigger toggle

- [ ] Toggle `test-echo` off
- [ ] Create another file in `test-triggers/` — no trigger should fire
- [ ] Toggle `test-echo` back on

## 8. Test the "Test trigger" button

- [ ] Edit the trigger
- [ ] Enter a file path in the "Test trigger" field (e.g. `test-triggers/hello.md`)
- [ ] Click **Test trigger**
- [ ] "Running test..." notification appears
- [ ] Result notification appears (success or error)

## 9. Test cron trigger

- [ ] Create a new trigger with event type: Cron schedule
- [ ] Set name: `test-cron`
- [ ] Set cron: `* * * * *` (every minute)
- [ ] Set prompt: `echo "Cron ping"`
- [ ] Click **Save**
- [ ] Wait ~1 minute
- [ ] History tab shows the cron execution entry
- [ ] Delete or disable the cron trigger after verification

## 10. Test template variables

- [ ] Create a trigger with prompt: `echo "path={{filePath}} name={{fileName}} folder={{folder}} vault={{vaultPath}}"`
- [ ] Fire it by creating a file matching the trigger filters
- [ ] Check History — output preview should show all variables resolved

## 11. Test content variable

- [ ] Create a trigger with prompt: `echo "Content length: {{content}}" | wc -c`
- [ ] Set it to fire on modify events in `test-triggers/`
- [ ] Edit `test-triggers/hello.md` and add some text
- [ ] Verify the trigger fires and reads file content

## 12. Test validation

- [ ] Try saving a trigger with empty name — should show "Trigger name is required"
- [ ] Try saving a trigger with empty prompt — should show "Prompt is required"
- [ ] Try saving a schedule trigger with invalid cron — should show cron error
- [ ] Try saving a schedule trigger with 3-field cron — should show cron error

## 13. Test queue behavior

- [ ] Set concurrency to 1 in settings
- [ ] Create a trigger with a long timeout (e.g. 120s) and a slow prompt
- [ ] Fire multiple triggers rapidly
- [ ] Check Status tab — should show running and pending counts

## 14. Test resume button

- [ ] Run a trigger with "Resumable" enabled
- [ ] Check History — entry should show a **Resume** button if session ID exists
- [ ] Click Resume — should show "Resuming session..." notification

## 15. Test delete trigger

- [ ] Click **Delete** on a trigger
- [ ] Confirm it disappears from the list
- [ ] Verify it no longer fires on matching events

## 16. Test master switch

- [ ] Toggle "Enable triggers" off in Configuration
- [ ] Create a file matching an active trigger — nothing should fire
- [ ] Toggle it back on

## 17. Test health check on startup

- [ ] Restart Obsidian (or disable/re-enable the plugin)
- [ ] If Claude CLI is available: no error notification
- [ ] If Claude CLI path is wrong: notification about CLI not found appears

## Cleanup

- [ ] Delete all test triggers
- [ ] Remove `test-triggers/` folder from vault
- [ ] Clear history via the History tab

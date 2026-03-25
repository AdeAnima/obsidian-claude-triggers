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

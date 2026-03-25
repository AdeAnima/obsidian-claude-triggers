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

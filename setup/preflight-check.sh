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

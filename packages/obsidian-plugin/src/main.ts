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

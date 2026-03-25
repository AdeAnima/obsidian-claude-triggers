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

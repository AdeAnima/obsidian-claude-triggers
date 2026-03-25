/* eslint-disable obsidianmd/ui/sentence-case -- proper nouns (Claude, CLI) are intentionally capitalized */
import { PluginSettingTab, Setting, App, Notice } from "obsidian";
import { runClaude } from "@obsidian-claude-triggers/core";
import type ClaudeTriggersPlugin from "./main";
import { TriggerEditorModal, type TriggerEditorTestConfig } from "./trigger-editor";
import { getHealthStatus } from "./health-check";
import * as path from "path";

export class ClaudeTriggersSettingTab extends PluginSettingTab {
  plugin: ClaudeTriggersPlugin;

  constructor(app: App, plugin: ClaudeTriggersPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    this.renderGeneral(containerEl);
    this.renderTriggers(containerEl);
    this.renderHistory(containerEl);
    this.renderStatus(containerEl);
  }

  private renderGeneral(containerEl: HTMLElement): void {
    new Setting(containerEl).setName("Configuration").setHeading();

    new Setting(containerEl)
      .setName("Enable triggers")
      .setDesc("Master switch for all trigger processing")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.globalEnabled).onChange(async (value) => {
          this.plugin.settings.globalEnabled = value;
          await this.plugin.saveSettings();
        })
      );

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

  private getTestConfig(): TriggerEditorTestConfig {
    return {
      claudePath: this.plugin.settings.claudePath,
      vaultPath: this.plugin.getVaultBasePath(),
    };
  }

  private renderTriggers(containerEl: HTMLElement): void {
    new Setting(containerEl).setName("Triggers").setHeading();

    new Setting(containerEl)
      .setName("Add trigger")
      .addButton((btn) =>
        btn.setButtonText("+ New trigger").setCta().onClick(() => {
          new TriggerEditorModal(this.app, null, (trigger) => {
            this.plugin.triggers.push(trigger);
            void this.plugin.saveTriggers().then(() => this.display());
          }, this.getTestConfig()).open();
        })
      );

    for (const trigger of this.plugin.triggers) {
      new Setting(containerEl)
        .setName(trigger.name || "(unnamed)")
        .setDesc(`${trigger.event.type}${trigger.event.cron ? ` — ${trigger.event.cron}` : ""}`)
        .addToggle((toggle) =>
          toggle.setValue(trigger.enabled).onChange(async (value) => {
            trigger.enabled = value;
            await this.plugin.saveTriggers();
          })
        )
        .addButton((btn) =>
          btn.setButtonText("Edit").onClick(() => {
            new TriggerEditorModal(this.app, trigger, (updated) => {
              const idx = this.plugin.triggers.findIndex((t) => t.id === updated.id);
              if (idx !== -1) this.plugin.triggers[idx] = updated;
              void this.plugin.saveTriggers().then(() => this.display());
            }, this.getTestConfig()).open();
          })
        )
        .addButton((btn) =>
          btn.setButtonText("Delete").setWarning().onClick(async () => {
            this.plugin.triggers = this.plugin.triggers.filter((t) => t.id !== trigger.id);
            await this.plugin.saveTriggers();
            this.display();
          })
        );
    }
  }

  private renderHistory(containerEl: HTMLElement): void {
    new Setting(containerEl).setName("History").setHeading();

    const entries = this.plugin.history.getAll().reverse();

    if (entries.length === 0) {
      containerEl.createEl("p", { text: "No execution history yet.", cls: "setting-item-description" });
      return;
    }

    new Setting(containerEl)
      .setName("Clear history")
      .addButton((btn) =>
        btn.setButtonText("Clear").setWarning().onClick(() => {
          this.plugin.history.clear();
          this.plugin.saveHistory();
          this.display();
        })
      );

    for (const entry of entries) {
      const statusBadge = entry.status === "completed" ? "✓" : entry.status === "timed_out" ? "⏱" : "✗";
      const desc = [
        entry.timestamp.slice(0, 19).replace("T", " "),
        `${Math.round(entry.duration / 1000)}s`,
        entry.error ? entry.error.slice(0, 80) : entry.outputPreview?.slice(0, 80) ?? "",
      ].join(" — ");

      const setting = new Setting(containerEl)
        .setName(`${statusBadge} ${entry.triggerName}`)
        .setDesc(desc);

      // Resume button for entries with sessionId (amendment #5)
      if (entry.sessionId) {
        setting.addButton((btn) =>
          btn.setButtonText("Resume").onClick(() => {
            runClaude({
              claudePath: this.plugin.settings.claudePath,
              prompt: "",
              cwd: this.plugin.getVaultBasePath(),
              extraFlags: ["--resume", entry.sessionId!],
              timeoutMs: this.plugin.settings.defaultTimeoutSeconds * 1000,
              onComplete: (result, error) => {
                if (error) {
                  new Notice(`Resume failed: ${error.slice(0, 100)}`);
                } else {
                  new Notice("Session resumed successfully");
                }
              },
            });
            new Notice("Resuming session...");
          })
        );
      }
    }
  }

  private renderStatus(containerEl: HTMLElement): void {
    new Setting(containerEl).setName("Status").setHeading();

    const statusEl = containerEl.createDiv({ cls: "claude-triggers-status" });
    statusEl.createEl("p", { text: "Checking..." });

    const pluginsDir = path.join(this.plugin.getVaultBasePath(), this.app.vault.configDir + "/plugins");
    void getHealthStatus(this.plugin.settings.claudePath, pluginsDir).then((status) => {
      statusEl.empty();

      const addRow = (label: string, value: string, ok: boolean) => {
        const row = statusEl.createDiv({ cls: "setting-item" });
        row.createEl("span", { text: `${ok ? "✓" : "✗"} ${label}: ` });
        row.createEl("span", { text: value });
      };

      addRow("CLI found", status.cliFound ? `${status.cliPath} (${status.cliVersion})` : "Not found", status.cliFound);
      addRow("Authenticated", status.authenticated ? "Yes" : "No", status.authenticated);
      addRow("Tray plugin", status.trayPluginInstalled ? "Installed" : "Not installed (optional)", status.trayPluginInstalled);

      const queueInfo = `${this.plugin.queue.activeCount} running, ${this.plugin.queue.size} pending`;
      addRow("Queue", queueInfo, true);
    });
  }
}

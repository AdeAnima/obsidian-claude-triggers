/* eslint-disable obsidianmd/ui/sentence-case -- UI text with parentheticals and proper nouns */
import { Modal, Setting, Notice, App } from "obsidian";
import type { Trigger, TriggerEventType, TemplateContext } from "@obsidian-claude-triggers/core";
import { resolveTemplate, runClaude } from "@obsidian-claude-triggers/core";
import * as path from "path";

export interface TriggerEditorTestConfig {
  claudePath: string;
  vaultPath: string;
}

export class TriggerEditorModal extends Modal {
  private trigger: Trigger;
  private onSave: (trigger: Trigger) => void;
  private isNew: boolean;
  private testConfig?: TriggerEditorTestConfig;

  constructor(app: App, trigger: Trigger | null, onSave: (trigger: Trigger) => void, testConfig?: TriggerEditorTestConfig) {
    super(app);
    this.isNew = !trigger;
    this.trigger = trigger
      ? { ...trigger, event: { ...trigger.event, filters: { ...trigger.event.filters } }, options: { ...trigger.options } }
      : {
          id: globalThis.crypto.randomUUID(),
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
    this.testConfig = testConfig;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.isNew ? "New trigger" : "Edit trigger" });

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
        if (ta) {
          ta.rows = 8;
          ta.addClass("claude-triggers-prompt-textarea");
        }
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

    // Test trigger section (amendment #3)
    if (this.testConfig) {
      let testFilePath = "";

      new Setting(contentEl)
        .setName("Test trigger")
        .setDesc("Enter a vault-relative file path to test with")
        .addText((text) =>
          text.setPlaceholder("path/to/file.md").onChange((v) => (testFilePath = v))
        )
        .addButton((btn) =>
          btn.setButtonText("Test trigger").onClick(() => {
            if (!this.trigger.prompt.trim()) {
              new Notice("Prompt is required to test");
              return;
            }

            const fileName = testFilePath ? path.basename(testFilePath) : "";
            const folder = testFilePath ? path.dirname(testFilePath) : "";
            const context: TemplateContext = {
              filePath: testFilePath,
              fileName,
              folder,
              vaultPath: this.testConfig!.vaultPath,
            };

            const resolvedPrompt = resolveTemplate(this.trigger.prompt, context);
            new Notice("Running test...");

            runClaude({
              claudePath: this.testConfig!.claudePath,
              prompt: resolvedPrompt,
              cwd: this.testConfig!.vaultPath,
              timeoutMs: (this.trigger.options.timeoutSeconds ?? 60) * 1000,
              onComplete: (result, error) => {
                if (error) {
                  new Notice(`Test failed: ${error.slice(0, 200)}`);
                } else {
                  new Notice(`Test succeeded: ${result?.result?.slice(0, 200) ?? "(no output)"}`);
                }
              },
            });
          })
        );
    }

    new Setting(contentEl)
      .addButton((btn) =>
        btn.setButtonText("Save").setCta().onClick(() => {
          if (!this.validate()) return;
          this.onSave(this.trigger);
          this.close();
        })
      )
      .addButton((btn) =>
        btn.setButtonText("Cancel").onClick(() => this.close())
      );
  }

  // Validation (amendment #10)
  private validate(): boolean {
    if (!this.trigger.name.trim()) {
      new Notice("Trigger name is required");
      return false;
    }
    if (!this.trigger.prompt.trim()) {
      new Notice("Prompt is required");
      return false;
    }
    if (this.trigger.event.type === "schedule") {
      const cron = this.trigger.event.cron?.trim();
      if (!cron || cron.split(/\s+/).length !== 5) {
        new Notice("Valid 5-field cron expression is required for schedule triggers");
        return false;
      }
    }
    return true;
  }

  onClose() {
    this.contentEl.empty();
  }
}

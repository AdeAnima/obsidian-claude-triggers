import { Plugin, Notice, TFile } from "obsidian";
import {
  DEFAULT_SETTINGS,
  findMatchingTriggers,
  resolveTemplate,
  runClaude,
  ExecutionQueue,
  HistoryManager,
  TriggerScheduler,
  shouldRunAt,
  type PluginSettings,
  type Trigger,
  type TriggerStore,
  type VaultEvent,
  type TemplateContext,
  type Job,
  type ClaudeResult,
} from "@obsidian-claude-triggers/core";
import { VaultEventListener } from "./event-listener";
import { getHealthStatus } from "./health-check";
import { ClaudeTriggersSettingTab } from "./settings-tab";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

export default class ClaudeTriggersPlugin extends Plugin {
  settings: PluginSettings = { ...DEFAULT_SETTINGS };
  triggers: Trigger[] = [];
  history!: HistoryManager;
  queue!: ExecutionQueue;
  scheduler!: TriggerScheduler;
  eventListener!: VaultEventListener;

  // Per-trigger debounce timers keyed by triggerId+filePath (amendment #1)
  private triggerDebouncers = new Map<string, ReturnType<typeof setTimeout>>();

  private get triggersPath(): string {
    return path.join(
      (this.app.vault.adapter as any).basePath,
      ".obsidian/plugins/claude-triggers/triggers.json"
    );
  }

  private get historyPath(): string {
    return path.join(
      (this.app.vault.adapter as any).basePath,
      ".obsidian/plugins/claude-triggers/history.json"
    );
  }

  private get vaultPath(): string {
    return (this.app.vault.adapter as any).basePath;
  }

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new ClaudeTriggersSettingTab(this.app, this));
    await this.loadTriggers();
    this.loadHistory();

    this.queue = new ExecutionQueue({
      concurrency: this.settings.defaultConcurrency,
      maxQueueSize: this.settings.maxQueueSize,
      executor: (job, done) => this.executeJob(job, done),
      onDrop: (job) => new Notice(`Queue full — skipped "${job.triggerName}"`),
      onJobComplete: (job, result, error) => this.onJobComplete(job, result, error),
    });

    this.eventListener = new VaultEventListener(
      this.app.vault,
      (event) => this.handleVaultEvent(event)
    );

    // Register vault events after layout is ready to avoid startup create events
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(this.app.vault.on("create", this.eventListener.onFileCreate));
      this.registerEvent(this.app.vault.on("modify", this.eventListener.onFileModify));
      this.registerEvent(this.app.vault.on("delete", this.eventListener.onFileDelete));
      this.registerEvent(this.app.vault.on("rename", this.eventListener.onFileRename));

      // Welcome modal if no triggers (amendment #4)
      if (this.triggers.length === 0) {
        new Notice("Claude Triggers: No triggers configured. Open Settings → Claude Triggers to create one.", 10000);
      }
    });

    // Start scheduler for cron triggers
    this.scheduler = new TriggerScheduler((now) => this.handleScheduleTick(now));
    this.scheduler.start();

    // Health check on startup
    this.checkHealth();

    console.log("Claude Triggers: loaded");
  }

  onunload() {
    this.scheduler?.stop();
    this.eventListener?.destroy();
    this.queue?.clear();
    for (const timer of this.triggerDebouncers.values()) {
      clearTimeout(timer);
    }
    this.triggerDebouncers.clear();
    console.log("Claude Triggers: unloaded");
  }

  private async checkHealth() {
    const pluginsDir = path.join(this.vaultPath, ".obsidian/plugins");
    const status = await getHealthStatus(this.settings.claudePath, pluginsDir);
    if (!status.cliFound) {
      new Notice("Claude Triggers: claude CLI not found. Check plugin settings.", 10000);
    } else if (!status.authenticated) {
      new Notice("Claude Triggers: claude CLI not authenticated. Run 'claude auth' in your terminal.", 10000);
    }
  }

  private handleVaultEvent(event: VaultEvent) {
    if (!this.settings.globalEnabled) return;
    const matched = findMatchingTriggers(this.triggers, event);
    for (const trigger of matched) {
      // Per-trigger debounce keyed by triggerId+filePath (amendment #1)
      const debounceKey = `${trigger.id}:${event.filePath}`;
      const existing = this.triggerDebouncers.get(debounceKey);
      if (existing) clearTimeout(existing);

      this.triggerDebouncers.set(
        debounceKey,
        setTimeout(() => {
          this.triggerDebouncers.delete(debounceKey);
          this.enqueueTrigger(trigger, event);
        }, trigger.options.debounceMs)
      );
    }
  }

  private handleScheduleTick(now: Date) {
    if (!this.settings.globalEnabled) return;
    for (const trigger of this.triggers) {
      if (!trigger.enabled || trigger.event.type !== "schedule" || !trigger.event.cron) continue;
      if (shouldRunAt(trigger.event.cron, now)) {
        this.enqueueTrigger(trigger);
      }
    }
  }

  private async enqueueTrigger(trigger: Trigger, event?: VaultEvent) {
    const context: TemplateContext = {
      filePath: event?.filePath ?? "",
      fileName: event?.fileName ?? "",
      folder: event?.folder ?? "",
      vaultPath: this.vaultPath,
    };

    // Read file content if template uses {{content}} or {{contentFile}}
    if (trigger.prompt.includes("{{content}}") || trigger.prompt.includes("{{contentFile}}")) {
      if (event?.filePath) {
        try {
          const file = this.app.vault.getAbstractFileByPath(event.filePath);
          if (file instanceof TFile) {
            const content = await this.app.vault.read(file);
            context.content = content;

            if (trigger.prompt.includes("{{contentFile}}")) {
              // Derive temp file extension from source file (amendment #9)
              const ext = event.extension || ".md";
              const tmpFile = path.join(os.tmpdir(), `claude-trigger-${Date.now()}${ext}`);
              fs.writeFileSync(tmpFile, content);
              context.contentFile = tmpFile;
            }
          }
        } catch (e) {
          console.error("Claude Triggers: failed to read file content", e);
        }
      }
    }

    const resolvedPrompt = resolveTemplate(trigger.prompt, context);
    const timeout = trigger.options.timeoutSeconds ?? this.settings.defaultTimeoutSeconds;

    const job: Job = {
      id: crypto.randomUUID(),
      triggerId: trigger.id,
      triggerName: trigger.name,
      prompt: resolvedPrompt,
      status: "pending",
      vaultPath: this.vaultPath,
      claudeFlags: trigger.options.claudeFlags,
      timeoutSeconds: timeout,
      retryOnFailure: trigger.options.retryOnFailure ?? false,
      resumable: trigger.options.resumable,
      filePath: event?.filePath,
      createdAt: Date.now(),
    };

    this.queue.enqueue(job);
  }

  private executeJob(
    job: Job,
    done: (result: ClaudeResult | null, error: string | null) => void
  ) {
    runClaude({
      claudePath: this.settings.claudePath,
      prompt: job.prompt,
      cwd: job.vaultPath,
      extraFlags: job.claudeFlags,
      timeoutMs: job.timeoutSeconds * 1000,
      onComplete: done,
    });
  }

  private onJobComplete(job: Job, result: ClaudeResult | null, error: string | null) {
    const entry = {
      triggerId: job.triggerId,
      triggerName: job.triggerName,
      sessionId: result?.session_id ?? null,
      timestamp: new Date().toISOString(),
      duration: result?.duration_ms ?? 0,
      status: (error ? (error === "Process timed out" ? "timed_out" : "failed") : "completed") as
        "completed" | "failed" | "timed_out",
      outputPreview: result?.result?.slice(0, 200) ?? null,
      error,
    };

    this.history.add(entry);
    this.saveHistory();

    if (error) {
      new Notice(`Claude Trigger "${job.triggerName}" failed: ${error.slice(0, 100)}`);
    }

    // Retry logic
    if (error && error !== "Process timed out" && job.retryOnFailure) {
      setTimeout(() => {
        const retryJob = { ...job, id: crypto.randomUUID(), retryOnFailure: false, createdAt: Date.now() };
        this.queue.enqueue(retryJob);
      }, 5000);
    }
  }

  async loadTriggers() {
    try {
      const raw = fs.readFileSync(this.triggersPath, "utf-8");
      const store: TriggerStore = JSON.parse(raw);
      this.triggers = store.triggers ?? [];
    } catch {
      this.triggers = [];
    }
  }

  async saveTriggers() {
    const store: TriggerStore = { schemaVersion: 1, triggers: this.triggers };
    const dir = path.dirname(this.triggersPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = this.triggersPath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, this.triggersPath);
  }

  private loadHistory() {
    try {
      const raw = fs.readFileSync(this.historyPath, "utf-8");
      this.history = HistoryManager.deserialize(raw, { maxEntries: 100 });
    } catch {
      this.history = new HistoryManager({ maxEntries: 100 });
    }
  }

  private saveHistory() {
    try {
      const dir = path.dirname(this.historyPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = this.historyPath + ".tmp";
      fs.writeFileSync(tmp, this.history.serialize());
      fs.renameSync(tmp, this.historyPath);
    } catch (e) {
      console.error("Claude Triggers: failed to save history", e);
    }
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

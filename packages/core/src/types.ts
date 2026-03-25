// Trigger event types
export type TriggerEventType = "create" | "modify" | "rename" | "delete" | "schedule";

export interface TriggerFilters {
  folders?: string[];
  extensions?: string[];
  namePattern?: string | null;
}

export interface TriggerEvent {
  type: TriggerEventType;
  cron?: string; // only for schedule type
  filters: TriggerFilters;
}

export interface TriggerOptions {
  timeoutSeconds: number;
  debounceMs: number;
  workingDirectory: "vault";
  claudeFlags?: string[];
  resumable: boolean;
  retryOnFailure?: boolean;
}

export interface Trigger {
  id: string;
  name: string;
  enabled: boolean;
  event: TriggerEvent;
  prompt: string;
  options: TriggerOptions;
}

export interface TriggerStore {
  schemaVersion: number;
  triggers: Trigger[];
}

// Vault event context passed from Obsidian to core
export interface VaultEvent {
  type: Exclude<TriggerEventType, "schedule">;
  filePath: string; // vault-relative
  fileName: string;
  folder: string;
  extension: string;
  oldPath?: string; // for rename events
}

// Template resolution context
export interface TemplateContext {
  filePath: string;
  fileName: string;
  folder: string;
  vaultPath: string;
  content?: string;
  contentFile?: string;
}

// Execution
export const TIMEOUT_ERROR = "Process timed out" as const;
export type JobStatus = "pending" | "running" | "completed" | "failed" | "timed_out";

export interface Job {
  id: string;
  triggerId: string;
  triggerName: string;
  prompt: string; // resolved prompt
  status: JobStatus;
  vaultPath: string;
  claudeFlags?: string[];
  timeoutSeconds: number;
  retryOnFailure: boolean;
  resumable: boolean;
  filePath?: string; // for deduplication
  createdAt: number;
}

export interface ClaudeResult {
  type: string;
  subtype: string;
  is_error: boolean;
  session_id: string;
  result: string;
  duration_ms: number;
}

export interface HistoryEntry {
  triggerId: string;
  triggerName: string;
  sessionId: string | null;
  timestamp: string; // ISO 8601
  duration: number; // ms
  status: "completed" | "failed" | "timed_out";
  outputPreview: string | null;
  error: string | null;
}

// Settings
export interface PluginSettings {
  claudePath: string;
  defaultConcurrency: number;
  defaultTimeoutSeconds: number;
  maxQueueSize: number;
  globalEnabled: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  claudePath: "claude",
  defaultConcurrency: 1,
  defaultTimeoutSeconds: 60,
  maxQueueSize: 20,
  globalEnabled: true,
};

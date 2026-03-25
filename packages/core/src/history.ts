import type { HistoryEntry } from "./types";

export interface HistoryOptions {
  maxEntries: number;
}

export class HistoryManager {
  private entries: HistoryEntry[] = [];
  private opts: HistoryOptions;

  constructor(opts: HistoryOptions) {
    this.opts = opts;
  }

  add(entry: HistoryEntry): void {
    this.entries.push(entry);
    this.prune();
  }

  getAll(): HistoryEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
  }

  serialize(): string {
    return JSON.stringify(this.entries, null, 2);
  }

  static deserialize(json: string, opts: HistoryOptions): HistoryManager {
    const manager = new HistoryManager(opts);
    try {
      manager.entries = JSON.parse(json);
    } catch {
      manager.entries = [];
    }
    manager.prune();
    return manager;
  }

  private prune(): void {
    if (this.entries.length > this.opts.maxEntries) {
      this.entries = this.entries.slice(-this.opts.maxEntries);
    }
  }
}

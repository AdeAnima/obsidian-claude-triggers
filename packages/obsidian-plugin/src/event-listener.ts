import { type TAbstractFile, TFile, Vault } from "obsidian";
import type { VaultEvent } from "@obsidian-claude-triggers/core";

export type EventCallback = (event: VaultEvent) => void;

export class VaultEventListener {
  private debouncers = new Map<string, ReturnType<typeof setTimeout>>();
  private recentCreates = new Map<string, number>(); // filePath → timestamp
  private callback: EventCallback;
  private debounceMs: number;
  private vault: Vault;

  constructor(vault: Vault, callback: EventCallback, defaultDebounceMs: number = 2000) {
    this.vault = vault;
    this.callback = callback;
    this.debounceMs = defaultDebounceMs;
  }

  private toVaultEvent(file: TAbstractFile, type: VaultEvent["type"], oldPath?: string): VaultEvent | null {
    if (!(file instanceof TFile)) return null;
    return {
      type,
      filePath: file.path,
      fileName: file.name,
      folder: file.parent?.path ?? "",
      extension: file.extension ? `.${file.extension}` : "",
      oldPath,
    };
  }

  onFileCreate = (file: TAbstractFile) => {
    const event = this.toVaultEvent(file, "create");
    if (!event) return;
    this.recentCreates.set(event.filePath, Date.now());
    setTimeout(() => this.recentCreates.delete(event.filePath), 500);
    this.callback(event);
  };

  onFileModify = (file: TAbstractFile) => {
    const event = this.toVaultEvent(file, "modify");
    if (!event) return;

    // Suppress modify within 500ms of create for same file
    const createTime = this.recentCreates.get(event.filePath);
    if (createTime && Date.now() - createTime < 500) return;

    // Trailing-edge debounce
    const key = `modify:${event.filePath}`;
    const existing = this.debouncers.get(key);
    if (existing) clearTimeout(existing);

    this.debouncers.set(
      key,
      setTimeout(() => {
        this.debouncers.delete(key);
        this.callback(event);
      }, this.debounceMs)
    );
  };

  onFileDelete = (file: TAbstractFile) => {
    const event = this.toVaultEvent(file, "delete");
    if (event) this.callback(event);
  };

  onFileRename = (file: TAbstractFile, oldPath: string) => {
    const event = this.toVaultEvent(file, "rename", oldPath);
    if (event) this.callback(event);
  };

  destroy(): void {
    for (const timer of this.debouncers.values()) {
      clearTimeout(timer);
    }
    this.debouncers.clear();
    this.recentCreates.clear();
  }
}

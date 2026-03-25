import type { Trigger, VaultEvent } from "./types";

export function matchTrigger(trigger: Trigger, event: VaultEvent): boolean {
  if (!trigger.enabled) return false;
  if (trigger.event.type === "schedule") return false;
  if (trigger.event.type !== event.type) return false;

  const { filters } = trigger.event;

  if (filters.folders && filters.folders.length > 0) {
    const matchesFolder = filters.folders.some(
      (folder) => event.filePath.startsWith(folder + "/") || event.folder === folder
    );
    if (!matchesFolder) return false;
  }

  if (filters.extensions && filters.extensions.length > 0) {
    const eventExt = event.extension.replace(/^\./, "");
    const matchesExt = filters.extensions.some(
      (ext) => ext.replace(/^\./, "") === eventExt
    );
    if (!matchesExt) return false;
  }

  if (filters.namePattern) {
    const regex = new RegExp(filters.namePattern);
    if (!regex.test(event.fileName)) return false;
  }

  return true;
}

export function findMatchingTriggers(triggers: Trigger[], event: VaultEvent): Trigger[] {
  return triggers.filter((t) => matchTrigger(t, event));
}

import type { TemplateContext } from "./types";

const VARIABLE_REGEX = /\{\{(\w+)\}\}/g;

const VARIABLE_MAP: Record<string, keyof TemplateContext> = {
  filePath: "filePath",
  fileName: "fileName",
  folder: "folder",
  vaultPath: "vaultPath",
  content: "content",
  contentFile: "contentFile",
};

export function resolveTemplate(template: string, context: TemplateContext): string {
  return template.replace(VARIABLE_REGEX, (match, varName: string) => {
    const key = VARIABLE_MAP[varName];
    if (key && context[key] !== undefined) {
      return String(context[key]);
    }
    return match; // leave unknown variables as-is
  });
}

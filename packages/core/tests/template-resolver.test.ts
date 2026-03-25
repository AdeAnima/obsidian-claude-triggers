import { describe, it, expect } from "vitest";
import { resolveTemplate } from "../src/template-resolver";
import type { TemplateContext } from "../src/types";

const ctx: TemplateContext = {
  filePath: "_inbox/my note.md",
  fileName: "my note.md",
  folder: "_inbox",
  vaultPath: "/Users/test/vault",
  content: "# Hello\nWorld",
};

describe("resolveTemplate", () => {
  it("resolves {{filePath}}", () => {
    expect(resolveTemplate("file: {{filePath}}", ctx)).toBe("file: _inbox/my note.md");
  });

  it("resolves {{fileName}}", () => {
    expect(resolveTemplate("name: {{fileName}}", ctx)).toBe("name: my note.md");
  });

  it("resolves {{folder}}", () => {
    expect(resolveTemplate("in {{folder}}", ctx)).toBe("in _inbox");
  });

  it("resolves {{vaultPath}}", () => {
    expect(resolveTemplate("vault: {{vaultPath}}", ctx)).toBe("vault: /Users/test/vault");
  });

  it("resolves {{content}}", () => {
    expect(resolveTemplate("content: {{content}}", ctx)).toBe("content: # Hello\nWorld");
  });

  it("resolves {{contentFile}}", () => {
    const ctxWithFile = { ...ctx, contentFile: "/tmp/abc123.md" };
    expect(resolveTemplate("read {{contentFile}}", ctxWithFile)).toBe("read /tmp/abc123.md");
  });

  it("resolves multiple variables", () => {
    const result = resolveTemplate("{{fileName}} in {{folder}}", ctx);
    expect(result).toBe("my note.md in _inbox");
  });

  it("leaves unknown variables as-is", () => {
    expect(resolveTemplate("{{unknown}}", ctx)).toBe("{{unknown}}");
  });

  it("handles empty prompt", () => {
    expect(resolveTemplate("", ctx)).toBe("");
  });
});

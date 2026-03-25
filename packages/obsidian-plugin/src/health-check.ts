import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export interface HealthStatus {
  cliFound: boolean;
  cliPath: string;
  cliVersion: string | null;
  authenticated: boolean;
  trayPluginInstalled: boolean;
}

export async function checkClaude(claudePath: string): Promise<{ found: boolean; version: string | null }> {
  try {
    const { stdout } = await execFileAsync(claudePath, ["--version"]);
    return { found: true, version: stdout.trim() };
  } catch {
    return { found: false, version: null };
  }
}

export async function checkAuth(claudePath: string): Promise<boolean> {
  try {
    await execFileAsync(claudePath, ["auth", "status"]);
    return true;
  } catch {
    return false;
  }
}

export function checkTrayPlugin(pluginsDir: string): boolean {
  try {
    const fs = require("fs");
    return fs.existsSync(`${pluginsDir}/obsidian-tray`);
  } catch {
    return false;
  }
}

export async function getHealthStatus(
  claudePath: string,
  pluginsDir: string
): Promise<HealthStatus> {
  const claude = await checkClaude(claudePath);
  const authenticated = claude.found ? await checkAuth(claudePath) : false;
  return {
    cliFound: claude.found,
    cliPath: claudePath,
    cliVersion: claude.version,
    authenticated,
    trayPluginInstalled: checkTrayPlugin(pluginsDir),
  };
}

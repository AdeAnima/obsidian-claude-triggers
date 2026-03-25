import { readFileSync, writeFileSync } from "fs";

const targetVersion = process.env.npm_package_version ?? process.argv[2];

if (!targetVersion) {
  console.error("Usage: node version-bump.mjs <version>");
  process.exit(1);
}

// Update root manifest.json
const rootManifest = JSON.parse(readFileSync("manifest.json", "utf8"));
rootManifest.version = targetVersion;
writeFileSync("manifest.json", JSON.stringify(rootManifest, null, "\t") + "\n");

// Update plugin manifest.json
const pluginManifest = JSON.parse(
  readFileSync("packages/obsidian-plugin/manifest.json", "utf8"),
);
pluginManifest.version = targetVersion;
writeFileSync(
  "packages/obsidian-plugin/manifest.json",
  JSON.stringify(pluginManifest, null, "\t") + "\n",
);

// Update versions.json with target version and minAppVersion from manifest
const versions = JSON.parse(readFileSync("versions.json", "utf8"));
versions[targetVersion] = rootManifest.minAppVersion;
writeFileSync("versions.json", JSON.stringify(versions, null, "\t") + "\n");

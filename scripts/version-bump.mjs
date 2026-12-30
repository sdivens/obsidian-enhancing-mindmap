import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

export function isValidVersion(version) {
  return typeof version === 'string' && VERSION_PATTERN.test(version);
}

export function validateVersion(version) {
  if (!isValidVersion(version)) {
    throw new Error(
      `Invalid version "${String(version)}": expected x.y.z without a "v" prefix`,
    );
  }
  return version;
}

export function detectIndent(text, fallback = '  ') {
  const match = String(text).match(/\n([ \t]+)"/);
  return match ? match[1] : fallback;
}

export function formatJson(value, indent) {
  return JSON.stringify(value, null, indent) + '\n';
}

export function bumpVersions({ packageJson, manifest, versions }, version) {
  validateVersion(version);
  const minAppVersion = manifest?.minAppVersion;
  if (typeof minAppVersion !== 'string' || minAppVersion.length === 0) {
    throw new Error('manifest.json is missing a valid "minAppVersion"');
  }
  return {
    packageJson: { ...packageJson, version },
    manifest: { ...manifest, version },
    versions: { ...versions, [version]: minAppVersion },
  };
}

export function bumpFilesInDir(dir, version) {
  validateVersion(version);
  const packagePath = path.join(dir, 'package.json');
  const manifestPath = path.join(dir, 'manifest.json');
  const versionsPath = path.join(dir, 'versions.json');

  const packageText = readFileSync(packagePath, 'utf8');
  const manifestText = readFileSync(manifestPath, 'utf8');
  const versionsText = readFileSync(versionsPath, 'utf8');

  const result = bumpVersions(
    {
      packageJson: JSON.parse(packageText),
      manifest: JSON.parse(manifestText),
      versions: JSON.parse(versionsText),
    },
    version,
  );

  writeFileSync(packagePath, formatJson(result.packageJson, detectIndent(packageText)));
  writeFileSync(manifestPath, formatJson(result.manifest, detectIndent(manifestText, '\t')));
  writeFileSync(versionsPath, formatJson(result.versions, detectIndent(versionsText, '\t')));

  return result;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(path.resolve(process.argv[1])) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const version = process.argv[2] ?? process.env.npm_package_version;
  try {
    validateVersion(version);
    const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    bumpFilesInDir(rootDir, version);
    console.log(`Bumped version to ${version}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

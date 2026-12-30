import { readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

export const REQUIRED_FILES = ['main.js', 'manifest.json', 'styles.css'];

export function isValidVersion(version) {
  return typeof version === 'string' && VERSION_PATTERN.test(version);
}

export function checkRelease({ version, packageJson, manifest, artifacts = {} }) {
  const errors = [];

  if (!isValidVersion(version)) {
    errors.push(
      `Invalid version "${String(version)}": expected x.y.z without a "v" prefix`,
    );
  }
  if (!packageJson || packageJson.version !== version) {
    errors.push(
      `package.json version "${packageJson?.version}" does not match release version "${version}"`,
    );
  }
  if (!manifest || manifest.version !== version) {
    errors.push(
      `manifest.json version "${manifest?.version}" does not match release version "${version}"`,
    );
  }
  for (const file of REQUIRED_FILES) {
    const size = artifacts[file];
    if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
      errors.push(`Required release file "${file}" is missing or empty`);
    }
  }
  return errors;
}

export function checkReleaseInDir(dir, version) {
  const readJson = (name) => {
    try {
      return JSON.parse(readFileSync(path.join(dir, name), 'utf8'));
    } catch {
      return undefined;
    }
  };

  const artifacts = {};
  for (const file of REQUIRED_FILES) {
    try {
      const stat = statSync(path.join(dir, file));
      artifacts[file] = stat.isFile() ? stat.size : 0;
    } catch {
      artifacts[file] = 0;
    }
  }

  return checkRelease({
    version,
    packageJson: readJson('package.json'),
    manifest: readJson('manifest.json'),
    artifacts,
  });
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
  const version = process.argv[2];
  if (!version) {
    console.error('Usage: node scripts/check-release.mjs <version>');
    process.exit(1);
  }
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const errors = checkReleaseInDir(rootDir, version);
  if (errors.length > 0) {
    for (const error of errors) {
      console.error(error);
    }
    process.exit(1);
  }
  console.log(`Release check passed for version ${version}`);
}

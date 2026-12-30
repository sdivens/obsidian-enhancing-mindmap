import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  bumpFilesInDir,
  bumpVersions,
  isValidVersion,
  validateVersion,
} from './version-bump.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

function makeFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'version-bump-test-'));
  const packageJson = { name: 'obsidian-enhancing-mindmap', version: '0.2.5' };
  const manifest = {
    id: 'obsidian-enhancing-mindmap',
    version: '0.2.5',
    minAppVersion: '1.0.0',
  };
  const versions = { '0.0.1': '0.9.12', '0.2.5': '0.9.12' };
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify(packageJson, null, 2) + '\n');
  writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, '\t') + '\n');
  writeFileSync(path.join(dir, 'versions.json'), JSON.stringify(versions, null, '\t') + '\n');
  return dir;
}

function readJson(dir, name) {
  return JSON.parse(readFileSync(path.join(dir, name), 'utf8'));
}

test('version-bump syncs package.json, manifest.json and versions.json', () => {
  const dir = makeFixture();
  try {
    const result = bumpFilesInDir(dir, '0.3.0');

    assert.equal(result.packageJson.version, '0.3.0');
    assert.equal(result.manifest.version, '0.3.0');
    assert.equal(result.versions['0.3.0'], '1.0.0');

    assert.equal(readJson(dir, 'package.json').version, '0.3.0');
    assert.equal(readJson(dir, 'manifest.json').version, '0.3.0');
    assert.equal(readJson(dir, 'versions.json')['0.3.0'], '1.0.0');

    // Preserve the manifest tab indent and end files with a newline.
    const manifestText = readFileSync(path.join(dir, 'manifest.json'), 'utf8');
    assert.ok(manifestText.startsWith('{\n\t"'), 'manifest should keep tab indent');
    assert.ok(manifestText.endsWith('\n'));
    assert.ok(readFileSync(path.join(dir, 'package.json'), 'utf8').endsWith('\n'));
    assert.ok(readFileSync(path.join(dir, 'versions.json'), 'utf8').endsWith('\n'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('version-bump preserves existing versions.json entries', () => {
  const dir = makeFixture();
  try {
    bumpFilesInDir(dir, '0.3.0');
    const versions = readJson(dir, 'versions.json');
    assert.equal(versions['0.0.1'], '0.9.12');
    assert.equal(versions['0.2.5'], '0.9.12');
    assert.equal(versions['0.3.0'], '1.0.0');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('version-bump pure function does not mutate its inputs', () => {
  const packageJson = { name: 'x', version: '0.2.5' };
  const manifest = { version: '0.2.5', minAppVersion: '0.9.12' };
  const versions = { '0.2.5': '0.9.12' };

  const result = bumpVersions({ packageJson, manifest, versions }, '1.0.0');

  assert.equal(packageJson.version, '0.2.5');
  assert.equal(manifest.version, '0.2.5');
  assert.deepEqual(versions, { '0.2.5': '0.9.12' });
  assert.equal(result.packageJson.version, '1.0.0');
  assert.equal(result.manifest.version, '1.0.0');
  assert.equal(result.versions['1.0.0'], '0.9.12');
});

test('version-bump rejects v-prefixed and malformed versions', () => {
  for (const bad of ['v1.2.3', '1.2', '', '1.2.3-beta', '1.2.3.4', 'a.b.c', undefined, null]) {
    assert.equal(isValidVersion(bad), false, String(bad));
    assert.throws(() => validateVersion(bad), /Invalid version/);
  }
  assert.equal(isValidVersion('0.2.5'), true);
  assert.equal(isValidVersion('10.20.30'), true);
});

test('version-bump leaves files unchanged on invalid version', () => {
  const dir = makeFixture();
  try {
    const before = readFileSync(path.join(dir, 'package.json'), 'utf8');
    assert.throws(() => bumpFilesInDir(dir, 'v1.2.3'), /Invalid version/);
    assert.throws(() => bumpFilesInDir(dir, '1.2'), /Invalid version/);
    assert.equal(readFileSync(path.join(dir, 'package.json'), 'utf8'), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('version-bump CLI exits non-zero for an invalid version', () => {
  const dir = makeFixture();
  try {
    mkdirSync(path.join(dir, 'scripts'));
    copyFileSync(path.join(scriptDir, 'version-bump.mjs'), path.join(dir, 'scripts', 'version-bump.mjs'));
    const result = spawnSync(process.execPath, [path.join(dir, 'scripts', 'version-bump.mjs'), 'v1.2.3'], {
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Invalid version/);
    assert.equal(readJson(dir, 'package.json').version, '0.2.5');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('version-bump CLI bumps files when run from a copied script', () => {
  const dir = makeFixture();
  try {
    mkdirSync(path.join(dir, 'scripts'));
    copyFileSync(path.join(scriptDir, 'version-bump.mjs'), path.join(dir, 'scripts', 'version-bump.mjs'));
    const result = spawnSync(process.execPath, [path.join(dir, 'scripts', 'version-bump.mjs'), '0.4.0'], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readJson(dir, 'package.json').version, '0.4.0');
    assert.equal(readJson(dir, 'manifest.json').version, '0.4.0');
    assert.equal(readJson(dir, 'versions.json')['0.4.0'], '1.0.0');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

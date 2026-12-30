import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkRelease, checkReleaseInDir, isValidVersion } from './check-release.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

const okPackage = { name: 'obsidian-enhancing-mindmap', version: '0.2.5' };
const okManifest = { id: 'obsidian-enhancing-mindmap', version: '0.2.5', minAppVersion: '0.9.12' };
const okArtifacts = { 'main.js': 1234, 'manifest.json': 340, 'styles.css': 100 };

function makeFixture({ packageVersion = '0.2.5', manifestVersion = '0.2.5', files = {} } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'check-release-test-'));
  writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ ...okPackage, version: packageVersion }, null, 2) + '\n',
  );
  writeFileSync(
    path.join(dir, 'manifest.json'),
    JSON.stringify({ ...okManifest, version: manifestVersion }, null, '\t') + '\n',
  );
  const contents = {
    'main.js': 'mainJs' in files ? files.mainJs : 'console.log(1);',
    'styles.css': 'stylesCss' in files ? files.stylesCss : 'body {}',
    ...files.extra,
  };
  for (const [name, content] of Object.entries(contents)) {
    if (content !== null) {
      writeFileSync(path.join(dir, name), content);
    }
  }
  return dir;
}

test('check-release passes when versions match and artifacts exist', () => {
  assert.deepEqual(
    checkRelease({ version: '0.2.5', packageJson: okPackage, manifest: okManifest, artifacts: okArtifacts }),
    [],
  );

  const dir = makeFixture();
  try {
    assert.deepEqual(checkReleaseInDir(dir, '0.2.5'), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check-release fails when package or manifest version mismatches', () => {
  const packageMismatch = checkRelease({
    version: '0.2.5',
    packageJson: { ...okPackage, version: '0.2.4' },
    manifest: okManifest,
    artifacts: okArtifacts,
  });
  assert.ok(packageMismatch.some((e) => e.includes('package.json')));

  const manifestMismatch = checkRelease({
    version: '0.2.5',
    packageJson: okPackage,
    manifest: { ...okManifest, version: '9.9.9' },
    artifacts: okArtifacts,
  });
  assert.ok(manifestMismatch.some((e) => e.includes('manifest.json')));

  const dir = makeFixture({ manifestVersion: '9.9.9' });
  try {
    const errors = checkReleaseInDir(dir, '0.2.5');
    assert.ok(errors.length > 0);
    assert.ok(errors.some((e) => e.includes('manifest.json')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check-release fails when a required artifact is missing or empty', () => {
  const missing = checkRelease({
    version: '0.2.5',
    packageJson: okPackage,
    manifest: okManifest,
    artifacts: { 'main.js': 0, 'manifest.json': 340 },
  });
  assert.ok(missing.some((e) => e.includes('main.js')));
  assert.ok(missing.some((e) => e.includes('styles.css')));

  const dir = makeFixture({ files: { mainJs: null, stylesCss: '' } });
  try {
    const errors = checkReleaseInDir(dir, '0.2.5');
    assert.ok(errors.some((e) => e.includes('main.js')));
    assert.ok(errors.some((e) => e.includes('styles.css')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check-release rejects v-prefixed and malformed versions', () => {
  for (const bad of ['v0.2.5', '0.2', '', '0.2.5-beta', undefined]) {
    assert.equal(isValidVersion(bad), false, String(bad));
    const errors = checkRelease({
      version: bad,
      packageJson: okPackage,
      manifest: okManifest,
      artifacts: okArtifacts,
    });
    assert.ok(errors.some((e) => e.includes('Invalid version')), String(bad));
  }
});

test('check-release CLI exits 0 on success and 1 on mismatch or missing arg', () => {
  const dir = makeFixture();
  try {
    mkdirSync(path.join(dir, 'scripts'));
    copyFileSync(path.join(scriptDir, 'check-release.mjs'), path.join(dir, 'scripts', 'check-release.mjs'));
    const script = path.join(dir, 'scripts', 'check-release.mjs');

    const ok = spawnSync(process.execPath, [script, '0.2.5'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /passed/);

    const mismatch = spawnSync(process.execPath, [script, '0.2.6'], { encoding: 'utf8' });
    assert.notEqual(mismatch.status, 0);
    assert.ok(mismatch.status === 1);
    assert.match(mismatch.stderr, /does not match/);

    const missingArg = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    assert.notEqual(missingArg.status, 0);
    assert.match(missingArg.stderr, /Usage/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

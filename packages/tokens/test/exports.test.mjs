import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

// Verifies the public `exports` map against the files the build actually generated.
// Run after `pnpm build` (turbo's `test` task depends on the upstream build).

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const targets = Object.entries(pkg.exports);

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

test('every export target is a string path to a generated file', () => {
  for (const [subpath, target] of targets) {
    assert.equal(typeof target, 'string', `${subpath} must map to a single file`);
    assert.ok(target.startsWith('./'), `${subpath} target must be package-relative`);
    assert.ok(existsSync(join(root, target)), `${subpath} -> ${target} does not exist; run the build`);
  }
});

test('every export target ships in the published `files` list', () => {
  for (const [subpath, target] of targets) {
    if (target === './package.json') continue;
    const covered = pkg.files.some((entry) => target.startsWith(`./${entry}/`) || target === `./${entry}`);
    assert.ok(covered, `${subpath} -> ${target} is not covered by "files"`);
  }
});

test('every generated artifact in dist is exported', () => {
  const exported = new Set(targets.map(([, target]) => resolve(root, target)));
  const generated = listFiles(join(root, 'dist'));
  assert.ok(generated.length > 0, 'dist is empty; run the build');
  const missing = generated.filter((file) => !exported.has(file)).map((file) => relative(root, file));
  assert.deepEqual(missing, [], `generated files with no export: ${missing.join(', ')}`);
});

test('legacy `main` entry stays aligned with the root export', () => {
  assert.equal(pkg.main, pkg.exports['.']);
});

test('JSON, CSS and native artifacts have the expected shape', () => {
  const nested = JSON.parse(readFileSync(join(root, pkg.exports['./json/tokens.json']), 'utf8'));
  const flat = JSON.parse(readFileSync(join(root, pkg.exports['./json/tokens.flat.json']), 'utf8'));
  assert.equal(typeof nested, 'object');
  assert.equal(typeof flat, 'object');
  assert.match(readFileSync(join(root, pkg.exports['./css/index.css']), 'utf8'), /--system-/);
  assert.match(readFileSync(join(root, pkg.exports['./swift/SvxTokens.swift']), 'utf8'), /SvxTokensLight/);
  assert.match(readFileSync(join(root, pkg.exports['./compose/SvxTokens.kt']), 'utf8'), /SvxTokensLight/);
});

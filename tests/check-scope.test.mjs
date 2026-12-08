import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { findViolations } from '../scripts/check-scope.mjs';

const guard = JSON.parse(readFileSync(new URL('../guards/H2-021.json', import.meta.url)));
const reasonFor = (path, symlink = false) => findViolations(guard, [{ path, symlink }])[0]?.reason;

test('path rules', () => {
  assert.equal(reasonFor('libs/local-runtime/workspace/a/b.ts'), undefined);
  assert.equal(reasonFor('libs/auth/login.ts'), 'outside allowed paths');
  assert.equal(reasonFor('.github/workflows/x.yml'), 'forbidden path');
  assert.equal(reasonFor('tests/workspace/.ENV.local'), 'forbidden path');
  assert.equal(reasonFor('tests/workspace/package.json'), 'dependency change');
  assert.equal(reasonFor('tests/workspace/link', true), 'symlink');
});

test('real git repo: rename out of scope and untracked files are caught', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scope-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  const write = (p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  const run = (...a) =>
    spawnSync('node', [resolve('scripts/check-scope.mjs'), resolve('guards/H2-021.json'), ...a], {
      cwd: dir,
      encoding: 'utf8',
    });
  try {
    git('init', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'test');
    write('libs/auth/login.ts', 'export const login = 1;\n');
    git('add', '.');
    git('commit', '-m', 'base');
    git('checkout', '-b', 'feature/H2-021');

    write('tests/workspace/ok.test.ts', 'ok\n');
    assert.equal(run('main').status, 0);

    mkdirSync(join(dir, 'libs/local-runtime/workspace'), { recursive: true });
    renameSync(join(dir, 'libs/auth/login.ts'), join(dir, 'libs/local-runtime/workspace/login.ts'));
    write('notes.txt', 'x\n');
    const local = run('main');
    assert.equal(local.status, 1);
    assert.match(local.stderr, /libs\/auth\/login\.ts/);
    assert.match(local.stderr, /notes\.txt/);

    git('add', '.');
    git('commit', '-m', 'change');
    const ci = run('main', 'HEAD');
    assert.equal(ci.status, 1);
    assert.match(ci.stderr, /libs\/auth\/login\.ts/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

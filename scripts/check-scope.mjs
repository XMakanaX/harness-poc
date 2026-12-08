// Usage: node scripts/check-scope.mjs <guard.json> <base> [head]
// With head: checks committed changes (CI). Without head: checks the working tree (local).
// Exit codes: 0 in scope, 1 violations, 2 could not check.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DEPENDENCY_FILES = /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|\.npmrc)$/;

function globToRegex(glob, flags) {
  const source = glob
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${source}$`, flags);
}

const matches = (path, globs, flags) => globs.some((g) => globToRegex(g, flags).test(path));

// Deny by default. Forbidden wins over allowed and ignores case.
export function findViolations(guard, changes) {
  const violations = [];
  for (const { path, symlink } of changes) {
    let reason;
    if (matches(path, guard.forbiddenPaths, 'i')) reason = 'forbidden path';
    else if (symlink) reason = 'symlink';
    else if (!guard.allowDependencyChanges && DEPENDENCY_FILES.test(path)) reason = 'dependency change';
    else if (!matches(path, guard.allowedPaths)) reason = 'outside allowed paths';
    if (reason) violations.push({ path, reason });
  }
  return violations;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// --no-renames: a rename shows as delete + add, so both paths get checked.
export function readChanges(base, head) {
  const mergeBase = git('merge-base', base, head ?? 'HEAD').trim();
  const range = head ? [mergeBase, head] : [mergeBase];
  const fields = git('diff', '--raw', '-z', '--no-renames', ...range, '--').split('\0');
  const changes = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const newMode = fields[i].split(' ')[1];
    changes.push({ path: fields[i + 1], symlink: newMode === '120000' });
  }
  if (!head) {
    const untracked = git('ls-files', '--others', '--exclude-standard', '--full-name', '-z', ':/');
    const root = git('rev-parse', '--show-toplevel').trim();
    for (const path of untracked.split('\0').filter(Boolean)) {
      changes.push({ path, symlink: lstatSync(`${root}/${path}`).isSymbolicLink() });
    }
  }
  return changes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [guardFile, base, head] = process.argv.slice(2);
    if (!guardFile || !base) throw new Error('usage: check-scope.mjs <guard.json> <base> [head]');
    const guard = JSON.parse(readFileSync(guardFile, 'utf8'));
    const changes = readChanges(base, head);
    const violations = findViolations(guard, changes);
    for (const v of violations) console.error(`BLOCKED ${JSON.stringify(v.path)}: ${v.reason}`);
    console.log(`${guard.taskId}: ${changes.length} changed, ${violations.length} violations`);
    process.exitCode = violations.length ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}

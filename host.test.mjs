import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('./') && !/\.[a-z]+$/.test(specifier)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });
const { default: hostEntry } = await import('./host.ts');

async function repo(t) {
  const dir = await mkdtemp(join(tmpdir(), 'factory-host-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  return dir;
}
const scaffold = dir => hostEntry.handlers.scaffold_specs(
  { projectPath: dir, factoryName: 'App', prefix: 'APP', mode: 'greenfield' },
  { signal: new AbortController().signal },
);

test('scaffolded docs say why each one is worth reading first', async t => {
  const dir = await repo(t);
  const { created } = await scaffold(dir);
  assert.deepEqual(created.sort(), ['.specify/memory/constitution.md', 'AGENTS.md', 'docs/architecture.md', 'docs/roadmap.md']);
  const agents = await readFile(join(dir, 'AGENTS.md'), 'utf8');
  assert.match(agents, /\| Document \| Read it before \| Because \|/);
  for (const doc of ['.specify/memory/constitution.md', 'docs/architecture.md', 'docs/roadmap.md']) {
    assert.ok(agents.includes(`| \`${doc}\` |`), doc);
  }
  const architecture = await readFile(join(dir, 'docs/architecture.md'), 'utf8');
  const header = architecture.split('\n').find(line => line.startsWith('| Path / Module'));
  assert.ok(header.includes('Read this first, because'));
  for (const line of architecture.split('\n').filter(line => line.startsWith('| '))) {
    assert.equal(line.split('|').length, header.split('|').length, line);
  }
});

test('scaffolding leaves an existing document alone', async t => {
  const dir = await repo(t);
  await writeFile(join(dir, 'AGENTS.md'), 'mine');
  const { existing } = await scaffold(dir);
  assert.ok(existing.includes('AGENTS.md'));
  assert.equal(await readFile(join(dir, 'AGENTS.md'), 'utf8'), 'mine');
});

test('the host worker deletes only an Explorer\'s branch, and not one still checked out', async t => {
  const dir = await repo(t);
  const git = (...args) => execFileSync('git', ['-c', 'user.email=t@example.org', '-c', 'user.name=T', ...args], { cwd: dir, encoding: 'utf8' });
  git('commit', '-q', '--allow-empty', '-m', 'start');
  const explorer = 'bb/app-16-explorer-tips-from-csv-thr_abc123';
  git('branch', explorer);
  git('branch', 'bb/app-15-builder-add-tax-thr_def456');
  const del = (branch, threadId = 'thr_abc123') => hostEntry.handlers.delete_explorer_branch({ projectPath: dir, branch, threadId }, { signal: new AbortController().signal });
  assert.deepEqual(await del(explorer), { deleted: true, missing: false, error: null });
  assert.equal(git('branch', '--list', explorer).trim(), '');
  assert.deepEqual(await del(explorer), { deleted: false, missing: true, error: null }, 'gone already: nothing more to do');
  // A Builder's branch for a task whose title has "explorer" in it: the role comes right after the number.
  git('branch', 'bb/app-18-builder-add-file-explorer-thr_abc123');
  for (const branch of ['bb/app-15-builder-add-tax-thr_def456', 'bb/app-18-builder-add-file-explorer-thr_abc123', 'main', 'master', '-D', 'bb/app-16-explorer-../../x-thr_abc123', 'bb/app-16-explorer-x --force-thr_abc123']) {
    const result = await del(branch);
    assert.equal(result.deleted, false, branch);
    assert.match(result.error, /isn't the branch of Explorer or design reviewer thr_abc123/, branch);
  }
  git('branch', 'bb/app-19-explorer-other-thr_zzz999');
  assert.match((await del('bb/app-19-explorer-other-thr_zzz999')).error, /isn't the branch of Explorer or design reviewer thr_abc123/, 'another Explorer\'s branch');
  const reviewer = 'bb/app-20-design-review-zoom-out-round-1-x-thr_abc123';
  git('branch', reviewer);
  assert.deepEqual(await del(reviewer), { deleted: true, missing: false, error: null }, 'a design reviewer\'s branch');
  git('branch', 'bb/app-21-planner-design-review-thr_abc123');
  assert.equal((await del('bb/app-21-planner-design-review-thr_abc123')).deleted, false, 'a Planner\'s branch, even with "design-review" in its title');
  assert.notEqual(git('branch', '--list', 'bb/app-18-builder-add-file-explorer-thr_abc123').trim(), '');
  assert.notEqual(git('branch', '--list', 'bb/app-15-builder-add-tax-thr_def456').trim(), '', 'a Builder\'s branch stays');
  const busy = 'bb/app-17-explorer-still-here-thr_abc123';
  const elsewhere = join(dir, '..', `${dir.split('/').at(-1)}-wt`);
  t.after(() => rm(elsewhere, { recursive: true, force: true }));
  git('worktree', 'add', '-q', '-b', busy, elsewhere);
  const refused = await del(busy);
  assert.equal(refused.deleted, false, 'git refuses a branch still checked out');
  assert.ok(refused.error !== null && refused.error.length > 0);
  const missingDir = await hostEntry.handlers.delete_explorer_branch({ projectPath: '/nowhere/at/all', branch: explorer, threadId: 'thr_abc123' }, { signal: new AbortController().signal });
  assert.match(missingDir.error, /isn't an accessible directory/);
  // Not a repository: git fails, which isn't "missing", so the branch isn't recorded as gone.
  const plain = await mkdtemp(join(tmpdir(), 'factory-plain-'));
  t.after(() => rm(plain, { recursive: true, force: true }));
  const notRepo = await hostEntry.handlers.delete_explorer_branch({ projectPath: plain, branch: explorer, threadId: 'thr_abc123' }, { signal: new AbortController().signal });
  assert.deepEqual([notRepo.deleted, notRepo.missing], [false, false]);
  assert.ok(notRepo.error !== null);
});

test('gh run list is allowed only for one commit\'s runs, as JSON with named fields and a limit', async () => {
  const { runListArgsAllowed } = await import('./host-contract.ts');
  const sha = 'a'.repeat(40);
  const ok = ['run', 'list', '--repo', 'owner/repo', '--commit', sha, '--json', 'name,workflowName,status,conclusion,createdAt,databaseId', '--limit', '50'];
  assert.ok(runListArgsAllowed(ok));
  assert.ok(runListArgsAllowed(['run', 'list', '--limit', '5', '--json', 'conclusion', '--commit', sha, '--repo', 'o/r']), 'in any order');
  assert.ok(!runListArgsAllowed(['run', 'view', '--repo', 'o/r', '--commit', sha, '--json', 'name', '--limit', '5']));
  assert.ok(!runListArgsAllowed(['run', 'list', '--repo', 'o/r', '--commit', sha, '--json', 'name', '--limit', '5', '--web', 'x']), 'no other flag');
  assert.ok(!runListArgsAllowed(['run', 'list', '--repo', 'o/r', '--commit', 'main', '--json', 'name', '--limit', '5']), 'a full commit SHA only');
  assert.ok(!runListArgsAllowed(['run', 'list', '--repo', 'o/r', '--commit', sha, '--json', 'name,jobs', '--limit', '5']), 'named fields only');
  assert.ok(!runListArgsAllowed(['run', 'list', '--repo', 'o/r', '--commit', sha, '--json', 'name', '--limit', '500']));
  assert.ok(!runListArgsAllowed(['run', 'list', '--repo', 'o/r', '--repo', 'o/r', '--json', 'name', '--limit', '5']), 'each flag once');
  const refused = await hostEntry.handlers.gh({ args: ['run', 'list', '--repo', 'o/r', '--branch', 'main', '--json', 'name', '--limit', '5'], stdin: null }, { signal: new AbortController().signal });
  assert.equal(refused.code, 126);
  assert.match(refused.stderr, /allowed only as/);
  const other = await hostEntry.handlers.gh({ args: ['run', 'rerun', '123'], stdin: null }, { signal: new AbortController().signal });
  assert.equal(other.code, 126);
});

test('clearing a finished worktree runs the committed teardown hook and deletes only ignored files, and never the project checkout', async t => {
  const dir = await repo(t);
  const outside = await mkdtemp(join(tmpdir(), 'factory-cache-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.email=t@example.org', '-c', 'user.name=T', ...args], { cwd, encoding: 'utf8' });
  await writeFile(join(dir, '.gitignore'), 'build/\n');
  // As LCS's does: the hook sources a helper next to itself.
  await writeFile(join(dir, '.bb-env-common.sh'), `cache="${join(outside, 'cache')}"\n`);
  await writeFile(join(dir, '.bb-env-teardown.sh'), `source "$(dirname -- "\${BASH_SOURCE[0]}")/.bb-env-common.sh"\nrm -f "$cache"\nprintf '%s' "$FACTORY_TEST_SECRET" > "${join(outside, 'env')}"\n`);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'start');
  const worktree = join(dir, '..', `${dir.split('/').pop()}-wt`);
  t.after(() => rm(worktree, { recursive: true, force: true }));
  git(dir, 'worktree', 'add', '-q', worktree);
  execFileSync('mkdir', ['-p', join(worktree, 'build'), join(dir, 'build')]);
  await writeFile(join(worktree, 'build', 'out.o'), 'x');
  await writeFile(join(dir, 'build', 'out.o'), 'x');
  await writeFile(join(worktree, 'notes.txt'), 'untracked work');
  await writeFile(join(outside, 'cache'), 'x');
  // An agent's edit on the task's branch never runs.
  await writeFile(join(worktree, '.bb-env-teardown.sh'), `touch "${join(outside, 'edited-hook-ran')}"\n`);
  await writeFile(join(worktree, '.bb-env-common.sh'), `touch "${join(outside, 'edited-helper-ran')}"\n`);
  process.env.FACTORY_TEST_SECRET = 'secret';
  t.after(() => { delete process.env.FACTORY_TEST_SECRET; });
  const clear = (worktreePath) => hostEntry.handlers.clear_worktree_caches({ projectPath: dir, worktreePath }, { signal: new AbortController().signal });
  assert.deepEqual(await clear(worktree), { teardown: 0, cleaned: true, gone: false, error: null });
  await assert.rejects(readFile(join(worktree, 'build', 'out.o')), 'ignored build output goes');
  await assert.rejects(readFile(join(outside, 'cache')), 'the hook freed its cache outside the worktree');
  await assert.rejects(readFile(join(outside, 'edited-hook-ran')), 'only the committed hook runs');
  await assert.rejects(readFile(join(outside, 'edited-helper-ran')), 'and only the committed helper');
  assert.equal(await readFile(join(outside, 'env'), 'utf8'), '', 'the daemon\'s own variables don\'t reach the hook');
  assert.equal(await readFile(join(worktree, 'notes.txt'), 'utf8'), 'untracked work', 'work git doesn\'t ignore stays');
  const refused = await clear(dir);
  assert.equal(refused.cleaned, false);
  assert.match(refused.error, /project's own checkout/);
  assert.equal(await readFile(join(dir, 'build', 'out.o'), 'utf8'), 'x', 'the project checkout is never cleaned');
  const vanished = await clear(join(dir, '..', 'no-such-worktree'));
  assert.equal(vanished.gone, true, 'a worktree already removed from disk has nothing to clear');
  const stray = await mkdtemp(join(tmpdir(), 'factory-stray-'));
  t.after(() => rm(stray, { recursive: true, force: true }));
  assert.equal((await clear(stray)).gone, true, 'nor does a folder that is no longer a git worktree');
  assert.equal(refused.gone, false, 'the project checkout is refused, not gone');
  const other = await repo(t);
  assert.match((await hostEntry.handlers.clear_worktree_caches({ projectPath: other, worktreePath: worktree }, { signal: new AbortController().signal })).error, /isn't a worktree of/);
});

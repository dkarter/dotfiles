#!/usr/bin/env bun
//MISE description="Synchronizes repo, local, and upstream skills into global skill directories"
//MISE alias="dots:skills:sync"
//USAGE flag "--generate-cli-skills <enabled>" help="Generate skills from installed CLIs" env="GENERATE_CLI_SKILLS" default="true" {
//USAGE   choices "true" "false"
//USAGE }

import {
  appendFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

const home = homedir();
const repoAgents = realpathSync('./agents');
const repoSkills = realpathSync('./agents/skills');
const localSkills = join(home, '.local', 'share', 'dotfiles', 'skills');
const destinations = [join(home, '.agents', 'skills'), join(home, '.claude', 'skills')];

const generators = [
  { name: 'lnr', output: 'SKILL.md', command: ['lnr', 'skill'] },
  { name: 'hwt', output: 'SKILL.md', command: ['hwt', 'skill'] },
  { name: 'hwt', output: 'references/config.md', command: ['hwt', 'skill', 'config'] },
  ...['hunk-review', 'hunk-extensions'].map((name) => ({
    name,
    output: 'SKILL.md',
    requiredCli: 'mise',
    command: ['sh', '-c', `cat "$(mise exec -- hunk skill path ${name})"`],
  })),
];

const stat = (path: string) => statSync(path, { throwIfNoEntry: false });
const lstat = (path: string) => lstatSync(path, { throwIfNoEntry: false });

function linkTarget(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return readlinkSync(path);
  }
}

function ensureSkillDir(path: string, oldTarget?: string) {
  const entry = lstat(path);
  if (entry?.isSymbolicLink()) {
    const target = linkTarget(path);
    if (target !== oldTarget) throw new Error(`${path} is a symlink to ${target}; refusing to replace it`);
    unlinkSync(path);
  } else if (entry && !entry.isDirectory()) {
    throw new Error(`${path} exists and is not a directory`);
  }
  mkdirSync(path, { recursive: true });
}

function removeEmptyDirs(...paths: string[]) {
  for (const path of new Set(paths)) {
    try {
      rmdirSync(path);
    } catch {
      // These directories may contain manually installed skills or references.
    }
  }
}

function generateCliSkills() {
  for (const { name, output, command, requiredCli = command[0] } of generators) {
    const skillDir = join(localSkills, name);
    const skillFile = join(skillDir, output);
    const outputDir = dirname(skillFile);
    if (!Bun.which(requiredCli)) {
      if (lstat(skillFile)) unlinkSync(skillFile);
      removeEmptyDirs(outputDir, skillDir);
      console.error(`Skipping generated skill ${name}: ${requiredCli} is not installed`);
      continue;
    }

    mkdirSync(outputDir, { recursive: true });
    const result = Bun.spawnSync(command, { stdout: 'pipe', stderr: 'pipe' });
    if (!result.success) {
      if (stat(skillFile)?.isFile()) {
        process.stderr.write(result.stderr);
        throw new Error(`Failed to generate skill ${name} with: ${command.join(' ')}`);
      }
      removeEmptyDirs(outputDir, skillDir);
      console.error(`Skipping generated skill ${name}: ${command.join(' ')} is not supported`);
      continue;
    }
    if (result.stdout.length === 0) throw new Error(`Generated skill ${name} is empty`);

    const tempDir = mkdtempSync(join(localSkills, `.${name}.generated.`));
    const tempFile = join(tempDir, 'output');
    try {
      writeFileSync(tempFile, result.stdout, { mode: 0o600 });
      renameSync(tempFile, skillFile);
    } finally {
      if (lstat(tempFile)) unlinkSync(tempFile);
      rmdirSync(tempDir);
    }
    console.log(`Generated ${name}/${output}`);
  }

  const hwtSkill = join(localSkills, 'hwt', 'SKILL.md');
  const hwtReference = join(localSkills, 'hwt', 'references', 'config.md');
  if (stat(hwtSkill)?.size && stat(hwtReference)?.size) {
    appendFileSync(
      hwtSkill,
      '\n## Synced Reference\n\n' +
        'The synchronized copy of `hwt skill config` is available at\n' +
        '[references/config.md](references/config.md). Read it only when changing\n' +
        'project configuration.\n',
    );
  }
}

function isManagedTarget(target: string): boolean {
  return target.startsWith(repoSkills + sep) || target.startsWith(localSkills + sep);
}

function visibleEntries(path: string): string[] {
  return readdirSync(path)
    .filter((name) => !name.startsWith('.'))
    .sort();
}

function skillNames(path: string): string[] {
  return visibleEntries(path).filter((name) => stat(join(path, name))?.isDirectory());
}

function needsLink(path: string, target: string): boolean {
  const entry = lstat(path);
  if (!entry) return true;
  if (!entry.isSymbolicLink()) throw new Error(`${path} exists and is not a managed symlink`);

  const current = linkTarget(path);
  if (current === target) return false;
  if (!isManagedTarget(current)) throw new Error(`${path} is a symlink to ${current}; refusing to replace it`);
  return true;
}

function syncBloodSkill() {
  const source = 'anomalyco/blood';
  const lock = join(home, '.agents', '.skill-lock.json');
  const installed = stat(lock) && JSON.parse(readFileSync(lock, 'utf8')).skills?.blood;
  if (installed && installed.source !== source) {
    throw new Error(`Refusing to replace blood from ${installed.source}`);
  }

  const [skill, link] = destinations.map((dir) => join(dir, 'blood'));
  const entry = lstat(skill);
  const alias = lstat(link);
  if (
    (entry && (!installed || !entry.isDirectory())) ||
    (alias && (!installed || !alias.isSymbolicLink() || resolve(dirname(link), readlinkSync(link)) !== skill))
  ) {
    throw new Error('Refusing to replace an unmanaged blood skill');
  }
  const complete = alias && stat(join(skill, 'SKILL.md'))?.isFile();
  const args = complete
    ? ['update', 'blood']
    : ['add', source, '--skill', 'blood', '--agent', 'opencode', 'claude-code'];
  const result = Bun.spawnSync(['aubx', 'skills', ...args, '-g', '-y'], {
    env: { ...process.env, SKILLS_NO_TELEMETRY: '1' },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (!result.success) {
    if (!complete) throw new Error('Failed to install the Blood skill');
    console.error('Failed to update the Blood skill; keeping the installed version');
  }
}

function syncSkills() {
  mkdirSync(localSkills, { recursive: true });
  mkdirSync(join(home, '.claude'), { recursive: true });
  ensureSkillDir(join(home, '.agents'), repoAgents);
  ensureSkillDir(destinations[0]);
  ensureSkillDir(destinations[1], repoSkills);

  if (process.env.usage_generate_cli_skills === 'true') generateCliSkills();

  // Local skills intentionally override repo skills with the same name.
  const localNames = new Set(skillNames(localSkills));
  const skills = [
    ...skillNames(repoSkills)
      .filter((name) => !localNames.has(name))
      .map((name) => ({ name, source: repoSkills })),
    ...[...localNames].map((name) => ({ name, source: localSkills })),
  ].map((skill) => ({ ...skill, target: realpathSync(join(skill.source, skill.name)) }));

  // Validate all destinations before removing stale links or installing new ones.
  for (const { name, target } of skills) {
    for (const destination of destinations) needsLink(join(destination, name), target);
  }

  const activeNames = new Set(skills.map((skill) => skill.name));
  for (const destination of destinations) {
    for (const name of visibleEntries(destination)) {
      const entry = join(destination, name);
      if (!activeNames.has(name) && lstat(entry)?.isSymbolicLink() && isManagedTarget(linkTarget(entry))) {
        unlinkSync(entry);
      }
    }
  }

  for (const { name, source, target } of skills) {
    console.log(`Installing skill ${name}${source === localSkills ? ' (local)' : ''}`);
    for (const destination of destinations) {
      const path = join(destination, name);
      if (!needsLink(path, target)) continue;
      if (!lstat(path)) {
        symlinkSync(target, path);
        continue;
      }

      // Keep the old link in place until the replacement is ready.
      const tempDir = mkdtempSync(join(destination, '.skill-link.'));
      const tempLink = join(tempDir, name);
      try {
        symlinkSync(target, tempLink);
        if (needsLink(path, target)) renameSync(tempLink, path);
      } finally {
        if (lstat(tempLink)) unlinkSync(tempLink);
        rmdirSync(tempDir);
      }
    }
  }

  if (!activeNames.has('blood')) syncBloodSkill();
}

try {
  syncSkills();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

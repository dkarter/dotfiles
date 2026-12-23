#!/usr/bin/env bun
//MISE description="Prompt to enable optional mise tool profiles"
//MISE raw=true

import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const inherit = { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' } as const;

function installTools(miseEnv?: string): never {
  const result = Bun.spawnSync(['mise', 'run', 'mise:tools:install'], {
    ...inherit,
    env: miseEnv === undefined ? process.env : { ...process.env, MISE_ENV: miseEnv },
  });
  process.exit(result.exitCode ?? 1);
}

if (!process.stdin.isTTY || !process.stdout.isTTY) installTools();

const optionalProfiles = ['extra', 'pdq'];
const zshrc = join(homedir(), '.zshrc.local');
const exportLine = /^[^\S\r\n]*export[^\S\r\n]+MISE_ENV=([^\n]*)(\n|$)/gm;
const initialContents = statSync(zshrc, { throwIfNoEntry: false }) ? readFileSync(zshrc, 'utf8') : '';
const profileValues = Array.from(initialContents.matchAll(exportLine), ([, value]) => value.match(/^(\S+)\s*$/)?.[1]);
const existingProfiles = (profileValues.findLast(Boolean) ?? '').split(',').filter(Boolean);
const preselected = existingProfiles.filter((profile) => optionalProfiles.includes(profile));

const selection = Bun.spawnSync(
  [
    'mise',
    'exec',
    'gum',
    '--',
    'gum',
    'choose',
    '--no-limit',
    '--selected',
    preselected.join(','),
    '--output-delimiter=,',
    '--header',
    'Select optional mise tool profiles',
    ...optionalProfiles,
  ],
  { ...inherit, stdout: 'pipe' },
);
if (!selection.success) process.exit(selection.exitCode ?? 1);

const profiles = existingProfiles.filter((profile) => !optionalProfiles.includes(profile));
profiles.push(...selection.stdout.toString().trimEnd().split(',').filter(Boolean));
const miseEnv = profiles.join(',');

// Keep any unrelated edits made while the picker was open.
const zshrcStat = statSync(zshrc, { throwIfNoEntry: false });
const contents = zshrcStat ? readFileSync(zshrc, 'utf8') : '';
const setting = `export MISE_ENV=${miseEnv}`;
const replaced = contents.replace(exportLine, (_line, _value, newline) => (miseEnv ? setting + newline : ''));
const updated = miseEnv && !exportLine.test(contents) ? `${contents}\n${setting}\n` : replaced;

if (updated !== contents) {
  const target = zshrcStat ? realpathSync(zshrc) : zshrc;
  const tempDir = mkdtempSync(`${target}.tmp.`);
  const tempFile = join(tempDir, 'zshrc');
  try {
    writeFileSync(tempFile, updated);
    if (zshrcStat) chmodSync(tempFile, zshrcStat.mode & 0o777);
    renameSync(tempFile, target);
  } finally {
    if (statSync(tempFile, { throwIfNoEntry: false })) unlinkSync(tempFile);
    rmdirSync(tempDir);
  }
}

console.log(miseEnv ? `Enabled mise profiles via MISE_ENV=${miseEnv} in ${zshrc}` : 'Keeping base mise toolset only.');
installTools(miseEnv);

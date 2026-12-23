#!/usr/bin/env bun
//MISE description="Configures the 1Password CLI apt repository"
//MISE hide=true
//MISE skip_if="test -s /etc/debsig/policies/AC2D62742012EA22/1password.pol && test -s /usr/share/debsig/keyrings/AC2D62742012EA22/debsig.gpg && test -s /usr/share/keyrings/1password-archive-keyring.gpg && test -s /etc/apt/sources.list.d/1password.list"

import { existsSync } from 'node:fs';
import { $ } from 'bun';

if (process.platform !== 'linux' || !existsSync('/etc/debian_version') || !Bun.which('apt')) process.exit(0);

const downloads = 'https://downloads.1password.com/linux';
const keyring = '/usr/share/keyrings/1password-archive-keyring.gpg';
const policyDir = '/etc/debsig/policies/AC2D62742012EA22';
const signatureDir = '/usr/share/debsig/keyrings/AC2D62742012EA22';

const architecture = (await $`dpkg --print-architecture`.text()).trim();
const { stdout: key } = await $`curl -fsS ${`${downloads}/keys/1password.asc`}`.quiet();
const { stdout: policy } = await $`curl -fsS ${`${downloads}/debian/debsig/1password.pol`}`.quiet();
const { stdout: dearmoredKey } = await $`gpg --dearmor --output - < ${key}`.quiet();
const source = `deb [arch=${architecture} signed-by=${keyring}] ${downloads}/debian/${architecture} stable main`;

await $`sudo mkdir -p ${policyDir}`;
await $`sudo mkdir -p ${signatureDir}`;
await $`sudo tee ${keyring} < ${dearmoredKey}`.quiet();
await $`sudo tee ${`${signatureDir}/debsig.gpg`} < ${dearmoredKey}`.quiet();
await $`sudo tee /etc/apt/sources.list.d/1password.list < ${Buffer.from(`${source}\n`)}`;
await $`sudo tee ${`${policyDir}/1password.pol`} < ${policy}`;

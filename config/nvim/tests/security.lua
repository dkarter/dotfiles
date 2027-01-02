-- Run with nvim --clean -l config/nvim/tests/security.lua
local cwd = vim.fn.getcwd()
vim.opt.runtimepath:prepend(cwd .. '/config/nvim')
local dir = vim.fn.tempname()
vim.env.XDG_STATE_HOME = dir .. '/state'
vim.env.XDG_CACHE_HOME = dir .. '/cache'
vim.env.HERDR_ENV = '1'
vim.env.HERDR_TAB_ID = 'security-test'
local context = vim.env.XDG_CACHE_HOME .. '/pi/editor-context/security-test.json'
for _, name in ipairs { 'one', 'two' } do
  vim.fn.mkdir(dir .. '/' .. name .. '/.git', 'p')
  vim.fn.writefile({ 'sample' }, dir .. '/' .. name .. '/file.lua')
end
vim.cmd.cd(dir .. '/one')
vim.o.undofile = true
vim.o.swapfile = true
vim.o.backup = true
vim.o.backupdir = '.'
vim.o.backupskip = ''
vim.o.undodir = '.'
vim.o.directory = '.'
local security = require 'core.security'
security.setup()
require('pi_editor_context').apply()
local attach = require('plugins.copilot').opts.should_attach
local format = require('plugins.conform').opts.format_on_save

vim.cmd.edit 'file.lua'
assert(not security.allowed(0) and not format(0))
vim.api.nvim_set_current_line 'unsaved'
vim.fn.confirm = function()
  return 2
end
vim.cmd.ProjectTrust()
assert(vim.api.nvim_get_current_line() == 'unsaved')
assert(security.allowed(0) and format(0) and attach(0))
assert(vim.wait(1000, function()
  return vim.fn.filereadable(context) == 1
end))
vim.cmd.write()
assert(vim.fn.filereadable 'file.lua~' == 1)
assert(vim.fn.filereadable(vim.fn.undofile 'file.lua') == 1)

vim.fn.writefile({ 'sample' }, '.env.local')
vim.cmd.edit '.env.local'
assert(vim.wait(1000, function()
  return vim.fn.filereadable(context) == 0
end))
assert(not attach(0) and not format(0) and not security.allowed(0))
assert(not vim.bo.swapfile and not vim.bo.undofile)
vim.api.nvim_set_current_line 'changed'
vim.cmd.write()
assert(vim.fn.filereadable '.env.local~' == 0)
assert(vim.fn.filereadable(vim.fn.undofile '.env.local') == 0)
for _, name in ipairs {
  'fnox.toml',
  'fnox.staging.toml',
  '.fnox.toml',
  '.fnox.local.toml',
  '.config/fnox/config.toml',
  '.config/age/keys.txt',
  '.config/sops/age/keys.txt',
  'pgpass',
  'server.key',
  '.aws/credentials',
  '.kube/config',
  'prod.tfvars.json',
  'pass.abc/test.txt',
} do
  vim.cmd.edit(name)
  assert(not attach(0) and not format(0) and not vim.bo.swapfile and not vim.bo.undofile, name)
end
vim.cmd.edit 'config.toml'
assert(attach(0) and format(0) and vim.bo.swapfile and vim.bo.undofile)
assert(vim.uv.fs_symlink(dir .. '/two/file.lua', 'link.lua'))
vim.cmd.edit 'link.lua'
assert(not security.allowed(0))
vim.cmd.edit '../two/file.lua'
assert(not security.allowed(0))

local function git(...)
  local result = vim.system({ 'git', '-c', 'core.hooksPath=/dev/null', ... }):wait()
  assert(result.code == 0, result.stderr)
end
git('init', '-q')
git(
  '-c',
  'user.name=Test',
  '-c',
  'user.email=test@example.invalid',
  'commit',
  '--no-gpg-sign',
  '--allow-empty',
  '-qm',
  'test'
)
git('worktree', 'add', '-q', '-b', 'feature', '../linked tree')
vim.cmd.edit '../linked tree/file.lua'
assert(security.allowed(0) and format(0))
vim.fn.mkdir '../copy'
vim.fn.writefile(vim.fn.readfile '../linked tree/.git', '../copy/.git')
vim.cmd.edit '../copy/file.lua'
assert(not security.allowed(0))
vim.cmd.edit '../linked tree/file.lua'
vim.cmd.ProjectUntrust()
assert(not security.allowed(0))
vim.cmd.edit 'file.lua'
assert(not security.allowed(0))
vim.cmd.edit '../linked tree/file.lua'
vim.cmd.ProjectTrust()
vim.cmd.edit 'file.lua'
assert(security.allowed(0) and vim.bo.undofile and vim.bo.swapfile)
vim.cmd.ProjectUntrust()
assert(not security.allowed(0))
vim.cmd.edit '../linked tree/file.lua'
assert(not security.allowed(0))
vim.cmd.cd(cwd)
vim.fn.delete(dir, 'rf')

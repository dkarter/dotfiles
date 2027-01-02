local M = {}

-- Use the same file patterns for backupskip and buffer protections. Backup
-- options are global, so toggling them on BufEnter would affect other writes.
local patterns = {
  '.env',
  '.env.*',
  '.envrc',
  'fnox.toml',
  'fnox.*.toml',
  '.fnox.toml',
  '.fnox.*.toml',
  '*/.config/fnox/*',
  '*/.config/age/*',
  '*/.config/sops/age/*',
  '.netrc',
  '.pgpass',
  'pgpass', -- mise links this checkout's source to ~/.pgpass
  '.npmrc',
  '.pypirc',
  '*/.ssh/*',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  'id_rsa*',
  'id_ed25519*',
  'id_ecdsa*',
  'id_dsa*',
  '*/.aws/*',
  '*/.kube/*',
  'kubeconfig*',
  'credentials',
  'credentials.*',
  'secrets',
  'secrets.*',
  '*.decrypted',
  '*.decrypted.*',
  '*/pass.*/*',
  '*/.password-store/*',
  '*.tfstate',
  '*.tfstate.*',
  '*.tfvars',
  '*.tfvars.json',
}
local matches = {}
for _, pattern in ipairs(patterns) do
  table.insert(matches, { path = pattern:find '/' ~= nil, regex = vim.regex(vim.fn.glob2regpat(pattern)) })
end

local function sensitive(path)
  local name = vim.fs.basename(path)
  for _, match in ipairs(matches) do
    if match.regex:match_str(match.path and path or name) then
      return true
    end
  end
  return false
end

function M.private(buf)
  if vim.b[buf].private_file then
    return true
  end
  local path = vim.api.nvim_buf_get_name(buf)
  local target = vim.uv.fs_realpath(path)
  return sensitive(path) or (target ~= nil and sensitive(target))
end

local decisions = {}
local store = vim.fn.stdpath 'state' .. '/trusted-projects'

-- Git can store absolute or relative paths on either side of a worktree link.
local function git_path(file, prefix)
  local stat = vim.uv.fs_lstat(file)
  if not stat or stat.type ~= 'file' or stat.size > 8192 then
    return
  end
  local ok, lines = pcall(vim.fn.readfile, file, '', 1)
  local line = ok and lines[1]
  if not line or not vim.startswith(line, prefix) then
    return
  end
  local path = line:sub(#prefix + 1)
  if not vim.startswith(path, '/') then
    path = vim.fs.dirname(file) .. '/' .. path
  end
  return vim.uv.fs_realpath(path)
end

local function repository(root)
  local gitfile = root .. '/.git'
  local admin = git_path(gitfile, 'gitdir: ')
  if not admin then
    return root
  end
  -- A checkout cannot claim another repository's trust with a .git file alone.
  local common = git_path(admin .. '/commondir', '')
  if not common or vim.fs.dirname(admin) ~= common .. '/worktrees' or git_path(admin .. '/gitdir', '') ~= gitfile then
    return root
  end
  -- Keep existing main-checkout approvals. Bare repositories have no main checkout.
  return vim.fs.basename(common) == '.git' and vim.fs.dirname(common) or common
end

local function project(dir)
  local git = vim.fs.root(dir, '.git')
  if git then
    return repository(git), true, true
  end
  local root = vim.fs.root(dir, { 'mix.exs', 'package.json', 'Cargo.toml', 'go.mod', 'pyproject.toml' })
  return root or dir, root ~= nil
end

local function marker(root)
  return store .. '/' .. vim.fn.sha256(root)
end

local function approved(root)
  if decisions[root] == nil and vim.fn.filereadable(marker(root)) == 1 then
    decisions[root] = true
  end
  return decisions[root] == true
end

local function buffer_root(buf)
  local path = vim.api.nvim_buf_get_name(buf)
  if path == '' or vim.bo[buf].buftype ~= '' or path:match '^%a[%w+.-]*://' then
    return
  end
  local dir = vim.uv.fs_realpath(vim.fs.dirname(path))
  if not dir then
    return
  end
  local root, recognized, git = project(dir)
  local target = vim.uv.fs_realpath(path)
  if target and vim.fs.dirname(target) ~= dir and project(vim.fs.dirname(target)) ~= root then
    return -- Do not let a symlink grant trust across projects.
  end
  return root, recognized, git
end

function M.allowed(buf)
  if M.private(buf) then
    return false
  end
  local root = buffer_root(buf)
  if not root or not approved(root) then
    return false
  end
  -- Some tools fall back to the editor's working directory.
  local cwd = vim.uv.cwd()
  if not cwd then
    return false
  end
  local working, recognized = project(cwd)
  return not recognized or approved(working)
end

local function ask(buf, explicit)
  local root, recognized, git = buffer_root(buf)
  if not root or M.private(buf) then
    return
  end
  if
    approved(root) or (not explicit and (not recognized or decisions[root] ~= nil or #vim.api.nvim_list_uis() == 0))
  then
    return
  end
  decisions[root] = false
  local choice = vim.fn.confirm(
    'Allow language servers, diagnostics and formatters to run project code in\n'
      .. vim.fn.strtrans(root)
      .. (git and '\nacross all branches and linked worktrees?' or '?'),
    '&Restricted\n&Trust project\n&Session only',
    1
  )
  if choice == 2 then
    vim.fn.mkdir(store, 'p')
    assert(vim.uv.fs_chmod(store, tonumber('700', 8)))
    vim.fn.writefile({ root }, marker(root))
  end
  decisions[root] = choice == 2 or choice == 3
end

local function detach(buf)
  for _, client in ipairs(vim.lsp.get_clients { bufnr = buf, _uninitialized = true }) do
    vim.lsp.buf_detach_client(buf, client.id)
  end
end

function M.setup()
  for _, pattern in ipairs(patterns) do
    vim.opt.backupskip:append(pattern)
  end
  local group = vim.api.nvim_create_augroup('ProjectSecurity', { clear = true })
  vim.api.nvim_create_autocmd({ 'BufReadPre', 'BufNewFile', 'BufFilePost', 'BufWritePre', 'FileType' }, {
    group = group,
    callback = function(ev)
      if M.private(ev.buf) then
        -- Keep protection after a rename: undo history may still contain secrets.
        vim.b[ev.buf].private_file = true
        vim.bo[ev.buf].swapfile = false
        vim.bo[ev.buf].undofile = false
        local path = vim.api.nvim_buf_get_name(ev.buf)
        if path ~= '' and not sensitive(path) then
          -- A symlink or rename can hide the sensitive name from backupskip.
          vim.opt.backupskip:append(vim.fn.escape(path, [[\*?[]{},]]))
        end
        detach(ev.buf)
      elseif ev.event == 'BufFilePost' and not M.allowed(ev.buf) then
        detach(ev.buf)
      elseif ev.event == 'BufReadPre' or ev.event == 'BufNewFile' or ev.event == 'FileType' then
        ask(ev.buf, false)
      end
    end,
  })
  vim.api.nvim_create_user_command('ProjectTrust', function()
    ask(0, true)
    if M.allowed(0) then
      -- Re-run filetype hooks without reloading or discarding unsaved edits.
      vim.api.nvim_exec_autocmds('FileType', { buffer = 0, modeline = false })
    else
      vim.notify 'Project tools restricted. Check the file and working directory.'
    end
  end, { desc = 'Trust project tools and activate them for this buffer' })
  vim.api.nvim_create_user_command('ProjectUntrust', function()
    local root = buffer_root(0)
    if root then
      if vim.fn.filereadable(marker(root)) == 1 then
        assert(vim.fn.delete(marker(root)) == 0, 'Could not remove trust for ' .. root)
      end
      decisions[root] = false
      for _, buf in ipairs(vim.api.nvim_list_bufs()) do
        if vim.api.nvim_buf_is_loaded(buf) and buffer_root(buf) == root then
          detach(buf)
        end
      end
      vim.notify 'Project tools restricted. Restart Neovim to stop any remaining processes.'
    end
  end, { desc = 'Forget project trust' })
end

return M

local M = {}
local handoff_pending = false

function M.in_native_herdr()
  return not require('core.utils').in_herdr() and vim.env.HC_TERMINAL_ID ~= nil
end

function M.in_rex()
  return vim.env.REX_SESSION ~= nil
    and vim.env.REX_BLOCK ~= nil
    and not require('core.utils').in_herdr()
    and not M.in_native_herdr()
    and vim.fn.executable 'rex' == 1
end

function M.enabled()
  return require('core.utils').in_herdr() or M.in_native_herdr() or M.in_rex()
end

local function native_socket_path()
  local app_home = vim.env.HERDR_APP_HOME
  if not app_home or app_home == '' then
    local config_home = vim.env.XDG_CONFIG_HOME
    if not config_home or config_home == '' then
      config_home = vim.uv.os_homedir() .. '/.config'
    end
    app_home = config_home .. '/herdr-app'
  end
  return app_home .. '/herdr-app.sock'
end

local function native_request(socket, request, callback)
  local pipe = assert(vim.uv.new_pipe(false))
  local timer = assert(vim.uv.new_timer())
  local chunks = {}

  local function finish(reply)
    if pipe:is_closing() then
      return
    end
    pipe:close()
    timer:close()
    callback(reply)
  end

  -- Herdr serves one newline-delimited JSON request per connection.
  timer:start(1000, 0, finish)
  local connect = pipe:connect(socket, function(connect_error)
    if connect_error or pipe:is_closing() then
      finish()
      return
    end

    local reading = pipe:read_start(function(read_error, chunk)
      if read_error or not chunk then
        finish()
        return
      end

      local newline = chunk:find('\n', 1, true)
      chunks[#chunks + 1] = newline and chunk:sub(1, newline - 1) or chunk
      if newline then
        local ok, reply = pcall(vim.json.decode, table.concat(chunks))
        finish(ok and type(reply) == 'table' and reply.error == nil and reply or nil)
      end
    end)
    if not reading then
      finish()
      return
    end

    local write = pipe:write(vim.json.encode(request) .. '\n', function(write_error)
      if write_error then
        finish()
      end
    end)
    if not write then
      finish()
    end
  end)
  if not connect then
    finish()
  end
end

local function native_pane(layout, address)
  for _, space in ipairs(layout.spaces or {}) do
    for _, tab in ipairs(space.tabs or {}) do
      for _, terminal in ipairs(tab.terminals or {}) do
        if terminal.terminal == address then
          return terminal.pane
        end
      end
    end
  end
end

local function focus_outer_pane(direction)
  if M.in_rex() then
    if handoff_pending then
      return
    end
    handoff_pending = true
    vim.system({
      'rex',
      '--timeout',
      '1s',
      'do',
      '-s',
      vim.env.REX_SESSION,
      '-b',
      vim.env.REX_BLOCK,
      'seamless_navigate',
      'direction=' .. direction,
      'from_editor=true',
    }, { timeout = 1500 }, function()
      handoff_pending = false
    end)
    return
  end

  if not M.in_native_herdr() then
    require('herdr-navigator').focus_herdr_pane(direction)
    return
  end

  -- An hc terminal can also run without the app, or be shown in an inactive tab.
  -- Only switch panes if this editor still owns the app's focused pane.
  if handoff_pending then
    return
  end
  handoff_pending = true
  local address = vim.env.HC_TERMINAL_ID
  local socket = native_socket_path()
  native_request(socket, { ls = true }, function(layout)
    local ok, pane = pcall(native_pane, layout or {}, address)
    if not ok or type(pane) ~= 'string' then
      handoff_pending = false
      return
    end

    native_request(socket, { status = true }, function(current)
      if not current or current.focused_pane ~= pane then
        handoff_pending = false
        return
      end

      native_request(socket, { ['do'] = 'pane.go', args = { direction = direction } }, function()
        handoff_pending = false
      end)
    end)
  end)
end

function M.navigate(vim_direction, herdr_direction)
  local window = vim.api.nvim_get_current_win()
  local config = vim.api.nvim_win_get_config(window)

  -- Snacks sidebar content floats over a real split. wincmd from the float
  -- returns to the editor even when moving away from the sidebar's outer edge.
  if vim.bo.filetype:match '^snacks_picker_' and config.relative == 'win' then
    local anchor = assert(config.win)
    while vim.api.nvim_win_get_config(anchor).relative == 'win' do
      anchor = assert(vim.api.nvim_win_get_config(anchor).win)
    end
    if vim.api.nvim_win_get_config(anchor).relative == '' then
      -- win_call avoids WinEnter, which would refocus Snacks' floating list.
      local neighbor = vim.api.nvim_win_call(anchor, function()
        return vim.fn.win_getid(vim.fn.winnr(vim_direction))
      end)
      if neighbor == anchor then
        focus_outer_pane(herdr_direction)
      else
        vim.api.nvim_set_current_win(neighbor)
      end
      return
    end
  end

  if not (M.in_native_herdr() or M.in_rex()) then
    require('herdr-navigator').navigate(vim_direction, herdr_direction)
  elseif pcall(vim.cmd.wincmd, vim_direction) and vim.api.nvim_get_current_win() == window then
    focus_outer_pane(herdr_direction)
  end
end

function M.navigate_terminal(vim_direction, herdr_direction)
  if not (M.in_native_herdr() or M.in_rex()) then
    require('herdr-navigator').navigate_terminal(vim_direction, herdr_direction)
    return
  end

  vim.cmd.stopinsert()
  M.navigate(vim_direction, herdr_direction)
end

function M.keymaps()
  local keys = {}
  for _, entry in ipairs {
    { 'h', 'left' },
    { 'j', 'down' },
    { 'k', 'up' },
    { 'l', 'right' },
  } do
    local key, direction = unpack(entry)
    keys[#keys + 1] = {
      '<C-' .. key .. '>',
      function()
        M.navigate(key, direction)
      end,
      mode = { 'n', 'x', 's' },
      desc = 'Navigate ' .. direction,
    }
    keys[#keys + 1] = {
      '<C-' .. key .. '>',
      function()
        M.navigate_terminal(key, direction)
      end,
      mode = 't',
      desc = 'Navigate ' .. direction,
    }
  end
  return keys
end

return M

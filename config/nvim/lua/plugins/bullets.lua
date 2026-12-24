-- automatic bulleted lists
local filetypes = { 'markdown', 'text', 'gitcommit', 'scratch' }

---@type LazySpec
return {
  'bullets-vim/bullets.nvim',
  ft = filetypes,
  event = 'User BulletsUntypedBuffer',
  init = function()
    vim.api.nvim_create_autocmd('BufWinEnter', {
      group = vim.api.nvim_create_augroup('BulletsLazyLoad', { clear = true }),
      callback = function(event)
        local buf = vim.bo[event.buf]
        if buf.buftype == '' and buf.filetype == '' then
          vim.api.nvim_exec_autocmds('User', { pattern = 'BulletsUntypedBuffer', modeline = false })
          return true
        end
      end,
    })
  end,
  opts = {
    enabled_file_types = filetypes,
    outline_levels = {},
    nested_checkboxes = false,
    enable_in_empty_buffers = true,
  },
  -- for dev uncomment this
  -- dir = '~/dev/bullets.nvim',
}

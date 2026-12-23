-- automatic bulleted lists
---@type LazySpec
return {
  'bullets-vim/bullets.nvim',
  ft = { 'markdown', 'text', 'gitcommit', 'scratch' },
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
    enabled_file_types = {
      'markdown',
      'text',
      'gitcommit',
      'scratch',
    },
    outline_levels = {},
    nested_checkboxes = false,
    enable_in_empty_buffers = true,
  },
  -- for dev uncomment this
  -- dir = '~/dev/bullets.nvim',
}

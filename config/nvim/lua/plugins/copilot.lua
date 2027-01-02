-- a distraction and chaos agent
---@type LazySpec
return {
  'zbirenbaum/copilot.lua',
  cmd = 'Copilot',
  event = 'User EditingInsertEnter',
  ---@module 'copilot'
  ---@type CopilotConfig
  opts = {
    should_attach = function(buf)
      return vim.bo[buf].buflisted and vim.bo[buf].buftype == '' and not require('core.security').private(buf)
    end,
    suggestion = {
      enabled = true,
      auto_trigger = true,
      keymap = {
        accept = '<C-\\>',
        next = '<M-]>',
        prev = '<M-[>',
        dismiss = '<C-[>',
      },
    },
  },
}

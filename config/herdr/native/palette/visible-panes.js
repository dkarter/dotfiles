import { hc, panes, terminalRows } from 'herdr';

export function visiblePanes(current) {
  const tab = panes().filter((pane) => pane.tab === current?.tab);
  const zoomed = tab.find((pane) => pane.zoomed);
  const visible = (zoomed ? [zoomed] : tab)
    .map((pane) => ({
      pane,
      terminal: (pane.pane === current?.pane ? current?.shown : null) ?? pane.terminal,
      title: pane.name || pane.title || 'Terminal',
    }))
    .filter(({ terminal }) => terminal);
  if (current?.terminal && !current.pane && !visible.some(({ terminal }) => terminal === current.terminal)) {
    visible.push({
      pane: { terminal: current.terminal, cwd: current.cwd },
      terminal: current.terminal,
      title: 'Terminal',
    });
  }
  return visible;
}

export async function terminalInfo(terminal) {
  const { code, stdout } = await hc(['get', '--json', terminal]);
  return code === 0 ? JSON.parse(stdout) : null;
}

export async function screenRows({ pane, terminal }, info) {
  const scroll = terminal === pane.terminal ? pane.scroll : null;
  let offset = scroll?.offset;
  let len = scroll?.len;
  if (!scroll) {
    // Alternate screens have no scroll position. Read only the active grid.
    if (!terminalRows(terminal, 0, 1)) return [];
    const size = await (info ?? terminalInfo(terminal));
    const total = terminalRows(terminal, 0, 1)?.total;
    if (!total || !Number.isSafeInteger(size?.rows) || size.rows <= 0) return [];
    offset = Math.max(0, total - size.rows);
    len = Math.min(total, size.rows);
  }
  const rows = [];
  for (let start = 0; start < len; start += 128) {
    const batch = terminalRows(terminal, offset + start, Math.min(128, len - start));
    if (!batch?.rows.length) break;
    rows.push(...batch.rows);
  }
  return rows;
}

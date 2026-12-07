import { View, div } from 'gpui-kit';
import { appHome, checking, closeOverlay, focused, hc, notify, openOverlay, panes, props, readTextFile } from 'herdr';

const mod = 'dotfiles-file-picker';

async function stopPicker(address) {
  await hc(['kill', address]);
  await hc(['rm', address]);
}

export default class VellumPicker extends View {
  init(_props, cx) {
    const { terminal, overlay, mode } = props() ?? {};
    this.terminal = terminal;
    if (checking() || terminal) return;
    const pane = focused();
    const target = pane?.shown ?? pane?.terminal;
    const title = mode === 'panes' ? 'Vellum · Panes' : 'Vellum · Files';
    const candidates =
      mode === 'panes'
        ? panes()
            .filter((item) => item.tab === pane?.tab && item.terminal)
            .map((item) => ({
              terminal: item.terminal,
              label: item.name || item.title || item.program?.name || 'Terminal',
              status: item.status || '',
              cwd: item.cwd || '',
              current: item.terminal === target ? 'current' : '',
            }))
        : null;
    cx.spawn(async () => {
      try {
        if (!target || !pane.cwd) throw new Error('Focus a terminal with a working directory.');
        if (candidates?.length === 0) throw new Error('No terminal panes in this tab.');
        const args = ['run', '--bg', '--no-notify', '--parent', target, '--cwd', pane.cwd];
        const script = `${appHome()}/mods/${mod}/pick.py`;
        const machine = target.includes('/') ? target.split('/')[0] : null;
        const extra = [];
        if (candidates) {
          const palette = await readTextFile(`${appHome()}/mods/${mod}/panes.toml`);
          if (!palette) throw new Error('Could not read the pane picker palette.');
          extra.push(palette, JSON.stringify(candidates));
        }
        if (machine) {
          const source = await readTextFile(script);
          if (!source) throw new Error('Could not read the Vellum launcher.');
          args.push('--on', machine, '--', 'python3', '-c', source, target, ...extra);
        } else {
          args.push('--', 'python3', script, target, ...extra);
        }
        const { code, stdout, stderr } = await hc(args);
        if (code !== 0) throw new Error(stderr.trim() || 'Could not start Vellum.');
        const { address } = JSON.parse(stdout);
        const current = focused();
        if (this.closed || (current?.shown ?? current?.terminal) !== target) {
          await stopPicker(address);
          closeOverlay(overlay);
          return;
        }
        closeOverlay(overlay);
        try {
          openOverlay({
            kind: 'dialog',
            modal: true,
            width: 0.8,
            height: 0.8,
            layout: {
              type: 'column',
              children: [
                { type: 'block', size: { px: 28 }, content: { mod, props: { terminal: address, title } } },
                { type: 'block', content: { terminal: address } },
              ],
            },
          });
        } catch (error) {
          await stopPicker(address);
          throw error;
        }
      } catch (error) {
        notify({ title, body: String(error), level: 'error' });
        closeOverlay(overlay);
      }
    });
  }

  async close() {
    this.closed = true;
    if (!this.terminal) return;
    const { code, stdout } = await hc(['get', this.terminal]);
    if (code === 0) {
      const picker = JSON.parse(stdout);
      if (picker.reason === 'exited' && picker.exit_code !== 0) {
        notify({
          title: props()?.title ?? 'Vellum',
          body: 'Vellum could not open or insert the selection.',
          level: 'error',
        });
      }
    }
    await stopPicker(this.terminal);
  }

  render() {
    const { terminal, overlay, title } = props() ?? {};
    if (!terminal) return div().w(0).h(0);
    return div()
      .size_full()
      .flex()
      .items_center()
      .justify_between()
      .px(12)
      .child(title)
      .child(
        div()
          .id('cancel')
          .cursor_pointer()
          .child('✕')
          .on_click(() => closeOverlay(overlay)),
      );
  }
}

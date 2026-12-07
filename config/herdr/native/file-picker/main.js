import { View, div } from 'gpui-kit';
import { appHome, checking, closeOverlay, focused, hc, notify, openOverlay, props, readTextFile } from 'herdr';

const mod = 'dotfiles-file-picker';

async function stopPicker(address) {
  await hc(['kill', address]);
  await hc(['rm', address]);
}

export default class FilePicker extends View {
  init(_props, cx) {
    const { terminal, overlay } = props() ?? {};
    this.terminal = terminal;
    if (checking() || terminal) return;
    const pane = focused();
    const target = pane?.shown ?? pane?.terminal;
    cx.spawn(async () => {
      try {
        if (!target || !pane.cwd) throw new Error('Focus a terminal with a working directory.');
        const args = ['run', '--bg', '--no-notify', '--parent', target, '--cwd', pane.cwd];
        const script = `${appHome()}/mods/${mod}/pick.py`;
        const machine = target.includes('/') ? target.split('/')[0] : null;
        if (machine) {
          const source = await readTextFile(script);
          if (!source) throw new Error('Could not read the Vellum launcher.');
          args.push('--on', machine, '--', 'python3', '-c', source, target.split('/')[1]);
        } else {
          args.push('--', 'python3', script, target);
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
                { type: 'block', size: { px: 28 }, content: { mod, props: { terminal: address } } },
                { type: 'block', content: { terminal: address } },
              ],
            },
          });
        } catch (error) {
          await stopPicker(address);
          throw error;
        }
      } catch (error) {
        notify({ title: 'Vellum file picker', body: String(error), level: 'error' });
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
        notify({ title: 'Vellum file picker', body: 'Vellum could not open or insert a file.', level: 'error' });
      }
    }
    await stopPicker(this.terminal);
  }

  render() {
    const { terminal, overlay } = props() ?? {};
    if (!terminal) return div().w(0).h(0);
    return div()
      .size_full()
      .flex()
      .items_center()
      .justify_between()
      .px(12)
      .child('Vellum · Files')
      .child(
        div()
          .id('cancel')
          .cursor_pointer()
          .child('✕')
          .on_click(() => closeOverlay(overlay)),
      );
  }
}

import { View, div } from 'gpui-kit';
import { checking, closeOverlay, openOverlay, props } from 'herdr';

export default class PanePicker extends View {
  init() {
    if (checking()) return;
    closeOverlay(props().overlay);
    openOverlay({
      mod: 'dotfiles-file-picker',
      kind: 'window',
      frame: 'none',
      props: { mode: 'panes' },
    });
  }

  render() {
    return div().size(0);
  }
}

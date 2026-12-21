import { View, div } from 'gpui-kit';
import { checking, closeOverlay, openOverlay, props } from 'herdr';

export default class DevDirectoryPicker extends View {
  init() {
    if (checking()) return;
    closeOverlay(props().overlay);
    openOverlay({
      mod: 'dotfiles-palette',
      kind: 'dialog',
      width: 510,
      height: 485,
      props: { mode: 'dev-directories' },
    });
  }

  render() {
    return div().size(0);
  }
}

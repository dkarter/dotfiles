import { View, div } from 'gpui-kit';
import { checking, closeOverlay, openOverlay, props } from 'herdr';

export default class LinksPicker extends View {
  init() {
    if (checking()) return;
    closeOverlay(props().overlay);
    openOverlay({ mod: 'dotfiles-palette', kind: 'dialog', width: 660, height: 420, props: { mode: 'links' } });
  }

  render() {
    return div().size(0);
  }
}

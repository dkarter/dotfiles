import { View, div } from 'gpui-kit';
import { checking, closeOverlay, openOverlay, props } from 'herdr';

export default class CollapseOtherTrees extends View {
  init() {
    if (checking()) return;
    closeOverlay(props().overlay);
    openOverlay({
      mod: 'dotfiles-palette',
      kind: 'popup',
      frame: 'none',
      width: 2,
      height: 2,
      props: { action: 'collapse-other-trees' },
    });
  }

  render() {
    return div().size(0);
  }
}

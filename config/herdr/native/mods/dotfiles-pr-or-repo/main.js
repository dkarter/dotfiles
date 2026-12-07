import { View, div } from 'gpui-kit';
import { checking, closeOverlay, openOverlay, props } from 'herdr';

export default class PullRequestOrRepo extends View {
  init() {
    if (checking()) return;
    closeOverlay(props().overlay);
    openOverlay({
      mod: 'dotfiles-palette',
      kind: 'window',
      frame: 'none',
      width: 2,
      height: 2,
      props: { action: 'pr-or-repo' },
    });
  }

  render() {
    return div().size(0);
  }
}

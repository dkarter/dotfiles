import { View, div } from 'gpui-kit';
import { checking, closeOverlay, openOverlay, props } from 'herdr';

export default class AgentPicker extends View {
  init() {
    if (checking()) return;
    closeOverlay(props().overlay);
    openOverlay({ mod: 'dotfiles-palette', kind: 'dialog', width: 510, height: 420, props: { mode: 'agents' } });
  }

  render() {
    return div().size(0);
  }
}

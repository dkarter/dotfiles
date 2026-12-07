import { View, div } from 'gpui-kit';
import { checking, closeOverlay, layouts, props, run, setShared, shared } from 'herdr';

const board = 'dotfiles-agent-board';
const previousLayout = `${board}.previous-layout`;

export default class ToggleAgentBoard extends View {
  init() {
    if (checking()) return;
    const current = shared('layout');
    if (current === board) {
      const previous = shared(previousLayout);
      run('layout.switch', { name: layouts().includes(previous) ? previous : 'main' });
    } else {
      if (current) setShared(previousLayout, current);
      run('layout.switch', { name: board });
    }
    const { overlay } = props();
    if (overlay) closeOverlay(overlay);
  }

  render() {
    return div().size(0);
  }
}

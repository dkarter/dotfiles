import { View, div } from 'gpui-kit';
import { checking, closeOverlay, focused, props, run, setShared, shared, spaces } from 'herdr';

const historyKey = 'dotfiles.spaces.focus-history';

function recordFocus() {
  const current = focused()?.space;
  const [last, previous] = shared(historyKey) ?? [];
  if (!current) return;
  if (current === last) return previous;
  setShared(historyKey, last ? [current, last] : [current]);
  return last;
}

export default class LastWorkspace extends View {
  init() {
    const overlay = props()?.overlay;
    if (checking() || !overlay) return;

    const previous = recordFocus();
    closeOverlay(overlay);
    if (previous && spaces().some(({ id }) => id === previous)) {
      run('space.select', { id: previous });
    }
  }

  render() {
    // The floating copy tracks focus without drawing anything.
    if (!checking() && !props()?.overlay) recordFocus();
    return div().size(0);
  }
}

import { View, div } from 'gpui-kit';
import { checking, closeOverlay, notify, props } from 'herdr';
import { pullRequestOrRepoUrl } from './actions.js';

export default class PullRequestOrRepo extends View {
  init(_props, cx) {
    if (checking()) return;
    const overlay = props().overlay;
    cx.spawn(async (cx) => {
      try {
        const url = await pullRequestOrRepoUrl();
        if (!this.closed) cx.open_url(url);
      } catch (error) {
        if (!this.closed) notify({ title: 'Open PR or repository', body: String(error), level: 'error' });
      } finally {
        if (!this.closed) closeOverlay(overlay);
      }
    });
  }

  close() {
    this.closed = true;
  }

  render() {
    return div().size(0);
  }
}

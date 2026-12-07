import { focused } from 'herdr';
import { screenRows, visiblePanes } from './visible-panes.js';

const urlTail = /(?:\([^\s<>\[\]{}()"'`\\]*\)|[^\s<>\[\]{}()"'`\\])*/.source;
const explicitHost = /https?:\/\/(?:\[[\da-f:.]+\](?::\d+)?|[^\s<>\[\]{}()"'`\\/?#]+)/.source;
// Match whole hostnames rather than fragments of email addresses or paths.
const bareDomain =
  /(?<![\p{L}\p{N}\p{M}_/@.%+\\-])(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+(?:xn--[a-z\d-]+|[a-z]{2,63})(?![\p{L}\p{N}\p{M}_@%+-]|\.[\p{L}\p{N}\p{M}-])/
    .source;
const bareHost = `${bareDomain}(?::(?<port>\\d+))?`;
const urlPattern = new RegExp(`(?:${explicitHost}|${bareHost})(?:[/?#]${urlTail})?`, 'giu');

function paneLinks(rows) {
  let text = '';
  for (const row of rows) {
    text += row.cells.map((cell) => cell.text || ' ').join('');
    if (!row.wrapped) text += '\n';
  }
  const wrapped = rows.at(-1)?.wrapped;
  return [...text.matchAll(urlPattern)]
    .filter((match) => !wrapped || match.index + match[0].length < text.length)
    .filter(({ groups }) => groups.port === undefined || Number(groups.port) <= 65535)
    .map(([url]) => url.replace(/[.,;:!?]+$/, ''))
    .map((url) => (/^https?:\/\//i.test(url) ? url : `https://${url}`))
    .filter((url) => /^https?:\/\/./i.test(url));
}

export async function visibleLinks() {
  const candidates = await Promise.all(
    visiblePanes(focused()).map(async (pane) => {
      const urls = paneLinks(await screenRows(pane));
      return urls.map((url) => [url, pane.title]);
    }),
  );
  const links = new Map();
  for (const [url, title] of candidates.flat()) {
    if (!links.has(url)) links.set(url, title);
  }
  return [...links].map(([label, hint]) => ({ label, hint, go: (_value, cx) => cx.open_url(label) }));
}

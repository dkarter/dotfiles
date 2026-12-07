import { home, setShared, shared } from 'herdr';
import { github } from './pull-requests.js';

export const ownersKey = 'dotfiles-agent-board.owners';
const cacheKey = 'dotfiles-agent-board.scoped-pr-counts';
export const loginPattern = /^[a-z0-9][a-z0-9-]{0,38}$/i;

export function normalizeOwners(owners) {
  const known = new Map();
  for (const owner of Array.isArray(owners) ? owners : []) {
    if (loginPattern.test(owner?.name ?? '') && ['user', 'org'].includes(owner.kind)) {
      known.set(owner.name.toLowerCase(), owner);
    }
  }
  return [...known.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function ownerScope(owners) {
  return owners.map(({ name, kind }) => `${kind}:${name.toLowerCase()}`).join(',');
}

export function readStats(viewer, owners) {
  return shared(cacheKey)?.[`${viewer.name.toLowerCase()}/${ownerScope(owners)}`];
}

export function saveStats(viewer, owners, stats) {
  const key = `${viewer.name.toLowerCase()}/${ownerScope(owners)}`;
  const previous = Object.entries(shared(cacheKey) ?? {})
    .filter(([id]) => id !== key)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, 11);
  setShared(cacheKey, Object.fromEntries([[key, stats], ...previous]));
}

async function api(endpoint, ...args) {
  const result = await github(['api', endpoint, '--hostname', 'github.com', ...args], { cwd: home() });
  if (result.code !== 0) {
    const response = `${result.stderr}\n${result.stdout}`;
    if (/single sign-on|conditional access/i.test(response)) throw new Error('GitHub SSO authorization required');
    if (/cannot be searched|permission to view/i.test(response)) throw new Error('GitHub owner access unavailable');
    throw new Error('GitHub refresh unavailable');
  }
  return result.stdout.trim();
}

export async function currentViewer() {
  const name = await api('user', '--jq', '.login');
  if (!loginPattern.test(name)) throw new Error('GitHub account unavailable.');
  return { name, kind: 'user' };
}

export async function listOwners(personal) {
  // Account token access or SSO may hide organization memberships.
  const orgs = await api('user/orgs', '--paginate', '--jq', '.[].login').catch(() => '');
  return normalizeOwners([personal, ...orgs.split('\n').map((name) => ({ name, kind: 'org' }))]);
}

export async function findOwner(name) {
  if (!loginPattern.test(name)) throw new Error('Enter a GitHub username or organization.');
  const owner = JSON.parse(
    await api(`users/${name}`, '--jq', '{name:.login, kind:(if .type == "Organization" then "org" else "user" end)}'),
  );
  if (!loginPattern.test(owner.name)) throw new Error('GitHub owner unavailable.');
  return owner;
}

function offset(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function localDay(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function isoTime(date) {
  return date.toISOString().replace('.000Z', 'Z');
}

function startOfDay(day) {
  return new Date(`${day}T00:00:00`);
}

export function isWorkday(day) {
  const weekday = startOfDay(day).getDay();
  return weekday >= 1 && weekday <= 4;
}

export function landingPeriods(today = new Date()) {
  const midnight = new Date(today);
  midnight.setHours(0, 0, 0, 0);
  const monday = offset(midnight, -((midnight.getDay() + 6) % 7));
  const historyStart = offset(midnight, -27);
  return {
    today: localDay(midnight),
    yesterday: localDay(offset(midnight, -1)),
    thisWeek: localDay(monday),
    previousWeek: localDay(offset(monday, -7)),
    start: isoTime(historyStart),
    trend: Array.from({ length: 7 }, (_, index) => localDay(offset(midnight, index - 6))),
    history: Array.from({ length: 28 }, (_, index) => localDay(offset(historyStart, index))),
  };
}

export function summarizeHistory(period, opened, landed) {
  const tally = (times) => {
    const dates = new Map();
    for (const time of times) {
      const date = new Date(time);
      if (!Number.isFinite(date.getTime())) continue;
      const day = localDay(date);
      dates.set(day, (dates.get(day) ?? 0) + 1);
    }
    return dates;
  };
  const openedByDay = tally(opened);
  const landedByDay = tally(landed);
  const day = (date) => ({ date, opened: openedByDay.get(date) ?? 0, landed: landedByDay.get(date) ?? 0 });
  const week = (counts) =>
    Array.from(counts).reduce(
      (total, [date, count]) => total + (date >= period.previousWeek && date < period.thisWeek ? count : 0),
      0,
    );
  return {
    today: day(period.today),
    yesterday: day(period.yesterday),
    lastWeek: { opened: week(openedByDay), landed: week(landedByDay) },
    trend: period.trend.map(day),
    history: period.history.map(day),
  };
}

async function search(query, field = '') {
  const output = await api(
    'search/issues',
    '-X',
    'GET',
    '-f',
    `q=${query}`,
    '-f',
    `per_page=${field ? 100 : 1}`,
    ...(field ? ['--paginate'] : []),
    '--jq',
    `{total:.total_count,incomplete:.incomplete_results${field ? `,times:[.items[] | ${field}]` : ''}}`,
  );
  const pages = output
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  if (!pages.length || pages.some((page) => page.incomplete)) throw new Error('GitHub returned partial results.');
  if (!field) return pages[0].total;
  const times = pages.flatMap((page) => page.times);
  if (times.length < pages[0].total) throw new Error('GitHub returned partial history.');
  return times.filter(Boolean);
}

function prQuery(viewer, owners) {
  const qualifier = owners.map(({ name, kind }) => `${kind}:${name}`).join(' ');
  return `is:pr author:${viewer.name} ${qualifier}`.trimEnd();
}

export function statsLinks(viewer, owners, date = new Date()) {
  if (!viewer) return {};
  const query = prQuery(viewer, owners);
  const period = landingPeriods(date);
  const url = (filter) => `https://github.com/search?type=pullrequests&q=${encodeURIComponent(`${query} ${filter}`)}`;
  const range = (filter, from, until) => {
    const lastSecond = new Date(until.getTime() - 1000);
    return `${filter}:${isoTime(from)}..${isoTime(lastSecond)}`;
  };
  const today = startOfDay(period.today);
  const tomorrow = offset(today, 1);
  const dateRanges = {
    today: [today, tomorrow],
    yesterday: [offset(today, -1), today],
    lastWeek: [startOfDay(period.previousWeek), startOfDay(period.thisWeek)],
    trend: [startOfDay(period.trend[0]), tomorrow],
    history: [startOfDay(period.history[0]), tomorrow],
  };
  // GitHub treats repeated date qualifiers as alternatives. Combine adjacent
  // workdays so each week needs only one qualifier.
  const workweeks = [];
  for (const day of period.history.filter(isWorkday)) {
    const from = startOfDay(day);
    const until = offset(from, 1);
    const previous = workweeks.at(-1);
    if (previous?.[1].getTime() === from.getTime()) previous[1] = until;
    else workweeks.push([from, until]);
  }
  const workweekFilter = (field) => workweeks.map(([from, until]) => range(field, from, until)).join(' ');
  return {
    open: url('is:open'),
    draft: url('is:open draft:true'),
    averageMerged: url(`is:merged ${workweekFilter('merged')}`),
    averageOpened: url(workweekFilter('created')),
    ...Object.fromEntries(
      Object.entries(dateRanges).map(([key, [from, until]]) => [key, url(`is:merged ${range('merged', from, until)}`)]),
    ),
    opened: Object.fromEntries(
      Object.entries(dateRanges).map(([key, [from, until]]) => [key, url(range('created', from, until))]),
    ),
  };
}

export async function fetchStats(viewer, owners, today = new Date()) {
  const query = prQuery(viewer, owners);
  const period = landingPeriods(today);
  const [open, draft, opened, landed] = await Promise.all([
    search(`${query} is:open`),
    search(`${query} is:open draft:true`),
    search(`${query} created:>=${period.start}`, '.created_at'),
    search(`${query} is:merged merged:>=${period.start}`, '.pull_request.merged_at'),
  ]);
  return { open, draft, ...summarizeHistory(period, opened, landed), updatedAt: Date.now() };
}

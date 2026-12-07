import { exec, readTextFile } from 'herdr';

export class WorktreeTickets {
  entries = new Map();
  pending = new Set();

  get(key) {
    return this.entries.get(key)?.ticket;
  }

  refresh(locations, cx) {
    const places = new Map(locations.filter(({ cwd }) => cwd).map((place) => [place.key, place]));
    for (const key of this.entries.keys()) if (!places.has(key)) this.entries.delete(key);
    const due = [...places.values()]
      .filter(({ key }) => !this.pending.has(key) && (this.entries.get(key)?.next ?? 0) <= Date.now())
      .slice(0, Math.max(0, 4 - this.pending.size));
    for (const { key } of due) this.pending.add(key);
    if (!due.length) return;

    cx.spawn(async (cx) => {
      await Promise.all(
        due.map(async ({ key, cwd, machine }) => {
          let ticket = this.get(key);
          try {
            const git = await exec(
              'git',
              ['rev-parse', '--path-format=absolute', '--absolute-git-dir', '--git-common-dir'],
              {
                cwd,
                on: machine,
                timeout: 4000,
              },
            );
            const [directory, common] = git.stdout.trimEnd().split('\n');
            if (git.code === 0 && directory && common && directory !== common) {
              const source = await readTextFile(`${directory}/hwt-ticket-metadata-v1.json`, { on: machine });
              const metadata = source ? JSON.parse(source) : null;
              ticket =
                typeof metadata?.url === 'string' &&
                /^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s\\]*)?$/i.test(metadata.url)
                  ? { url: metadata.url, label: metadata.identifier || 'Ticket' }
                  : null;
            } else if (git.code === 0 || /not a git repository/i.test(git.stderr)) {
              ticket = null;
            }
          } catch {
            // Keep a known ticket if the machine is briefly unavailable.
          }
          this.entries.set(key, { ticket, next: Date.now() + 60_000 });
          this.pending.delete(key);
        }),
      );
      cx.notify();
    });
  }
}

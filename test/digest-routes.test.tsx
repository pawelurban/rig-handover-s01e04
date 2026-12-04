import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Night } from '../src/digest/types.js';

const runsDir = mkdtempSync(join(tmpdir(), 'rig-routes-'));
afterAll(() => rmSync(runsDir, { recursive: true, force: true }));

const config = { adapter: 'shim', installed: '2026-10-29T14:06:00+01:00', beatEverySeconds: 60, runsDir };
const app = createApp(config);

const line = (at: string, job: string, status: string, owner: string | null, error?: string) =>
  JSON.stringify({ at, job, status, owner, ...(error === undefined ? {} : { error }) });

writeFileSync(
  join(runsDir, '2026-01-01.jsonl'),
  [
    line('2026-01-01T02:00:00+01:00', 'zeta/job', 'ok', 'ann'),
    line('2026-01-01T02:05:00+01:00', 'alpha/job', 'retry', null, 'timeout'),
    line('2026-01-01T02:10:00+01:00', 'alpha/job', 'fail', null, 'boom'),
    line('2026-01-01T02:15:00+01:00', 'mid/job', 'ok', 'bob'),
  ].join('\n') + '\n',
);
writeFileSync(join(runsDir, '2026-01-02.jsonl'), '');
writeFileSync(
  join(runsDir, '2026-01-03.jsonl'),
  [line('2026-01-03T02:00:00+01:00', 'only/job', 'ok', 'ann'), 'not json at all'].join('\n') + '\n',
);

describe('GET /digest/:night', () => {
  it('renders a good night', async () => {
    const res = await app.request('/digest/2026-01-01');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('digest · 2026-01-01');
    expect(html).toContain('alpha/job');
    expect(html).not.toContain('did not parse');
    expect(html).not.toContain('nothing ran');
  });

  it('answers 404 for a night with no file', async () => {
    const res = await app.request('/digest/2026-01-09');
    expect(res.status).toBe(404);
  });

  it('says nothing ran on the empty night', async () => {
    const res = await app.request('/digest/2026-01-02');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('nothing ran');
  });

  it('says a line did not parse on a night with a bad line', async () => {
    const res = await app.request('/digest/2026-01-03');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('1 line did not parse');
    expect(html).toContain('only/job');
  });
});

describe('GET /api/digest/:night', () => {
  it('returns the good night as JSON', async () => {
    const res = await app.request('/api/digest/2026-01-01');
    const data = (await res.json()) as Night;
    expect(res.status).toBe(200);
    expect(data.night).toBe('2026-01-01');
    expect(data.badLines).toBe(0);
    expect(data.rows).toHaveLength(3);
  });

  it('answers 404 for a night with no file', async () => {
    const res = await app.request('/api/digest/2026-01-09');
    expect(res.status).toBe(404);
  });

  it('returns rows [] for the empty night', async () => {
    const res = await app.request('/api/digest/2026-01-02');
    const data = (await res.json()) as Night;
    expect(res.status).toBe(200);
    expect(data.rows).toEqual([]);
    expect(data.badLines).toBe(0);
  });

  it('counts the bad line', async () => {
    const res = await app.request('/api/digest/2026-01-03');
    const data = (await res.json()) as Night;
    expect(data.badLines).toBe(1);
    expect(data.rows.map((r) => r.job)).toEqual(['only/job']);
  });
});

describe('page and JSON agree', () => {
  it('list the same jobs in the same order', async () => {
    const html = await (await app.request('/digest/2026-01-01')).text();
    const data = (await (await app.request('/api/digest/2026-01-01')).json()) as Night;
    const jobs = data.rows.map((r) => r.job);
    expect(jobs).toEqual(['alpha/job', 'mid/job', 'zeta/job']);
    const onPage = [...html.matchAll(/<td>([a-z]+\/job)<\/td>/g)].map((m) => m[1]);
    expect(onPage).toEqual(jobs);
  });
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readNight } from '../src/digest/read.js';

const tmp = mkdtempSync(join(tmpdir(), 'rig-digest-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('readNight on runs/2026-10-28.jsonl', () => {
  const night = readNight('runs', '2026-10-28');

  it('finds 5 jobs sorted by job and 1 bad line', () => {
    expect(night).not.toBeNull();
    expect(night!.night).toBe('2026-10-28');
    expect(night!.badLines).toBe(1);
    expect(night!.rows.map((r) => r.job)).toEqual([
      'digest/render',
      'fixtures/refresh',
      'lane/sync',
      'notes/backup',
      'rig/rotate-logs',
    ]);
  });

  it('counts parsed lines per status', () => {
    expect(night!.counts).toEqual({ ok: 10, retry: 4, fail: 1 });
  });

  it('aggregates runs, retries, last status and error, keeping offsets', () => {
    const byJob = Object.fromEntries(night!.rows.map((r) => [r.job, r]));
    expect(byJob['fixtures/refresh']).toEqual({
      job: 'fixtures/refresh',
      owner: 'rook',
      runs: 4,
      retries: 3,
      lastStatus: 'ok',
      lastError: 'upstream 503',
      firstAt: '2026-10-29T01:30:00+01:00',
      lastAt: '2026-10-29T01:37:00+01:00',
    });
    expect(byJob['lane/sync']).toMatchObject({
      runs: 8,
      retries: 1,
      lastStatus: 'ok',
      lastError: 'lock held',
      firstAt: '2026-10-28T23:00:06+01:00',
      lastAt: '2026-10-29T05:00:04+01:00',
    });
    expect(byJob['notes/backup']).toMatchObject({ lastStatus: 'fail', lastError: 'quota exceeded', owner: 'lane-07' });
    expect(byJob['rig/rotate-logs']).toMatchObject({ runs: 1, retries: 0, lastError: null });
  });

  it('keeps a row whose owner is null', () => {
    const row = night!.rows.find((r) => r.job === 'digest/render');
    expect(row).toMatchObject({ owner: null, runs: 1, lastStatus: 'ok' });
  });
});

describe('readNight edge cases', () => {
  it('returns null when the file does not exist', () => {
    expect(readNight(tmp, '1999-01-01')).toBeNull();
  });

  it('returns no rows and zero counts for an empty file', () => {
    writeFileSync(join(tmp, 'empty.jsonl'), '');
    expect(readNight(tmp, 'empty')).toEqual({
      night: 'empty',
      rows: [],
      badLines: 0,
      counts: { ok: 0, retry: 0, fail: 0 },
    });
  });

  it('takes owner from the latest line, null included, and counts shape errors as bad', () => {
    const lines = [
      '{"at":"2026-11-01T01:00:00+01:00","job":"a","status":"ok","owner":"rook"}',
      '{"at":"2026-11-01T02:00:00+01:00","job":"a","status":"fail","owner":null,"error":"boom"}',
      '{"at":"2026-11-01T03:00:00+01:00","job":"a","status":"weird","owner":"rook"}',
      '{"at":"2026-11-01T03:00:00+01:00","status":"ok","owner":"rook"}',
      '[1,2]',
      '',
      '   ',
    ];
    writeFileSync(join(tmp, 'owners.jsonl'), lines.join('\n') + '\n');
    const night = readNight(tmp, 'owners');
    expect(night!.badLines).toBe(3);
    expect(night!.counts).toEqual({ ok: 1, retry: 0, fail: 1 });
    expect(night!.rows).toEqual([
      {
        job: 'a',
        owner: null,
        runs: 2,
        retries: 0,
        lastStatus: 'fail',
        lastError: 'boom',
        firstAt: '2026-11-01T01:00:00+01:00',
        lastAt: '2026-11-01T02:00:00+01:00',
      },
    ]);
  });
});

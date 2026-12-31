// Future-dated sync changes.
//
// `applyChanges` applies a change only when no newer row exists, so a single
// future-dated write makes every later real edit to that row look stale — they
// are skipped silently, on every device, for good. A wrong CMOS clock is enough
// to cause it; no attacker needed. These tests pin the guard and, more
// importantly, the ORDER: the filter has to run before `compact`, or the
// legitimate older change for the same row is lost along with the bad one.

import { SyncChange, partitionByFutureSkew, SyncService } from './sync.service';

const NOW = Date.parse('2026-12-31T10:00:00.000Z');

const ch = (
  pkKey: string,
  ts: string,
  op: 'U' | 'D' = 'U',
  tbl = 'menu_items',
): SyncChange => ({
  tbl,
  pk: { id: pkKey },
  pkKey,
  op,
  row: op === 'U' ? { id: pkKey } : null,
  ts,
});

const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

describe('partitionByFutureSkew', () => {
  it('accepts a change dated in the past — offline-first tills legitimately push old rows', () => {
    const { accepted, conflicts } = partitionByFutureSkew(
      [ch('a', at(-7 * 24 * 3_600_000))],
      NOW,
    );
    expect(conflicts).toHaveLength(0);
    expect(accepted).toHaveLength(1);
  });

  it('accepts a change inside the window, ahead of this clock', () => {
    const { accepted, conflicts } = partitionByFutureSkew(
      [ch('a', at(4 * 60_000))],
      NOW,
    );
    expect(conflicts).toHaveLength(0);
    expect(accepted).toHaveLength(1);
  });

  it('refuses a change dated beyond the window and says by how much', () => {
    const { accepted, conflicts } = partitionByFutureSkew(
      [ch('a', at(90 * 60_000))],
      NOW,
    );
    expect(accepted).toHaveLength(0);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].tbl).toBe('menu_items');
    expect(conflicts[0].pk).toBe('a');
    expect(conflicts[0].error).toContain('future');
    // The operator needs the number to know how wrong the clock is.
    expect(conflicts[0].error).toContain('90 min');
  });

  it('keeps the good rows of a mixed batch', () => {
    const { accepted, conflicts } = partitionByFutureSkew(
      [ch('ok', at(-60_000)), ch('bad', at(60 * 60_000))],
      NOW,
    );
    expect(accepted.map((c) => c.pkKey)).toEqual(['ok']);
    expect(conflicts.map((c) => c.pk)).toEqual(['bad']);
  });

  it('refuses an unparseable timestamp rather than guessing', () => {
    const { accepted, conflicts } = partitionByFutureSkew(
      [ch('a', 'not-a-date')],
      NOW,
    );
    expect(accepted).toHaveLength(0);
    expect(conflicts[0].error).toContain('could not be read');
  });
});

describe('a future-dated entry must not shadow its row', () => {
  // This is the actual defect from the audit: compact() keeps the newest change
  // per row, so filtering afterwards would already have dropped the legitimate
  // older change and left the row stuck. The guard therefore runs first.
  it('leaves the older legitimate change intact when one entry is future-dated', () => {
    const batch = [
      ch('a', at(-3_600_000)), // real edit, an hour ago
      ch('a', at(48 * 3_600_000)), // clock 2 days ahead
    ];

    // What the guard produces: the bad entry is out, the good one survives.
    const { accepted, conflicts } = partitionByFutureSkew(batch, NOW);
    expect(conflicts).toHaveLength(1);
    expect(accepted).toHaveLength(1);
    expect(accepted[0].ts).toBe(at(-3_600_000));

    // And compacting the guard's output still keeps that row, which is the
    // whole point: filtering after compacting would have produced an empty
    // batch here and silently lost the edit.
    const compacted = SyncService.compact(accepted);
    expect(compacted).toHaveLength(1);
    expect(compacted[0].ts).toBe(at(-3_600_000));

    // Counter-check: the opposite order really is broken, so this test would
    // fail if the guard moved after the compaction.
    const wrongOrder = partitionByFutureSkew(SyncService.compact(batch), NOW);
    expect(wrongOrder.accepted).toHaveLength(0);
  });
});

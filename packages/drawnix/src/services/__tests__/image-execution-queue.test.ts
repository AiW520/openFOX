import { describe, expect, it, vi } from 'vitest';
import { ImageExecutionQueue, imageConcurrency, QueuedImageCancelled } from '../image-execution-queue';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

describe('page image execution', () => {
  it.each([[undefined, 3], ['4K', 2], ['8k', 1], ['4096x2304', 2], ['4096×8192', 1]] as const)(
    'bounds bursts for %s across callers', async (size, expected) => {
      const q = new ImageExecutionQueue();
      const first = deferred();
      let active = 0, peak = 0;
      const jobs = Array.from({ length: 100 }, (_, i) => q.run(String(i), imageConcurrency({ size }), async () => {
        peak = Math.max(peak, ++active);
        try { await first.promise; return i; } finally { active--; }
      }));
      expect(q.snapshot().waiting).toHaveLength(100 - expected);
      first.resolve();
      expect(await Promise.all(jobs)).toEqual(Array.from({ length: 100 }, (_, i) => i));
      expect(peak).toBe(expected);
      expect(q.snapshot().running).toBe(0);
    }
  );

  it('does not let smaller requests bypass or overlap an 8K job', async () => {
    const q = new ImageExecutionQueue();
    const a = deferred(), b = deferred();
    const start = vi.fn();
    const work = [q.run('a', 3, () => a.promise), q.run('b', 1, () => b.promise), q.run('c', 3, start)];
    expect(q.snapshot().waiting).toEqual(['b', 'c']);
    a.resolve();
    await work[0];
    expect(start).not.toHaveBeenCalled();
    b.resolve();
    await Promise.all(work);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('cancels waiting jobs without submitting, promotes selected jobs and releases failures', async () => {
    const q = new ImageExecutionQueue();
    q.setPaused(true);
    const starts: string[] = [];
    const controller = new AbortController();
    const jobs = ['a', 'b', 'c', 'd'].map(id => q.run(id, 1, async () => {
      starts.push(id);
      if (id === 'd') throw new Error('Failed to fetch');
    }, id === 'b' ? controller.signal : undefined));
    const done = Promise.allSettled(jobs);
    controller.abort();
    q.cancel('c');
    q.prioritize('d');
    q.setOnline(false);
    q.setPaused(false);
    expect(starts).toEqual([]);
    q.setOnline(true);
    const results = await done;
    expect(starts).toEqual(['d', 'a']);
    expect(results[1]).toMatchObject({status: 'rejected', reason: { name: 'AbortError' }});
    expect((results[2] as PromiseRejectedResult).reason).toBeInstanceOf(QueuedImageCancelled);
    expect(q.snapshot().waiting).toHaveLength(0);
    expect(q.snapshot().running).toBe(0);
  });
});

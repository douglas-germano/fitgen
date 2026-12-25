import assert from 'node:assert/strict';
import test from 'node:test';

import { createSetQueue } from '../src/lib/set-queue.ts';

const memory = () => {
  const data = new Map();
  return { getItemSync: (k) => data.get(k) ?? null, setItemSync: (k, v) => void data.set(k, v), removeItemSync: (k) => void data.delete(k) };
};
const item = (set, extra = {}) => ({ session: 's1', exercise: 'e1', set, reps: 10, weight: 40, ...extra });
const refused = (error) => error.message === 'refused';

test('sets survive without signal and after the app closes, then go in order', async () => {
  const storage = memory();
  const offline = createSetQueue(storage, async () => { throw new Error('network'); }, refused);
  offline.add(item(1)); offline.add(item(2)); offline.add(item(1, { weight: 45 }));
  assert.equal((await offline.flush('s1')).left, 2);

  const sent = [];
  const reopened = createSetQueue(storage, async (i) => void sent.push([i.set, i.weight]), refused);
  assert.deepEqual(await reopened.flush('s1'), { left: 0, rejected: [] });
  assert.deepEqual(sent, [[2, 40], [1, 45]]);
  assert.equal(storage.getItemSync('workout.pending-sets'), null);
});

test('a refused set is reported and does not hold the others', async () => {
  const queue = createSetQueue(memory(), async (i) => { if (i.set === 1) throw new Error('refused'); }, refused);
  queue.add(item(1)); queue.add(item(2));
  const result = await queue.flush('s1');
  assert.equal(result.left, 0);
  assert.deepEqual(result.rejected.map((r) => r.item.set), [1]);
});

test('a set corrected while being sent is sent again', async () => {
  const sent = [];
  const queue = createSetQueue(memory(), async (i) => { sent.push(i.weight); if (sent.length === 1) queue.add(item(1, { weight: 50 })); }, refused);
  queue.add(item(1));
  await Promise.all([queue.flush('s1'), queue.flush('s1')]);
  assert.deepEqual(sent, [40, 50]);
});

test('sets of another workout are dropped or ignored', async () => {
  const queue = createSetQueue(memory(), async () => {}, refused);
  queue.add(item(1)); queue.add(item(1, { session: 's2' }));
  assert.equal(queue.pending('s1').length, 0);
  queue.clear('s2');
  assert.equal(queue.pending('s2').length, 0);
});

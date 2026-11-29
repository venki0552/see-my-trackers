import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventually } from '../../src/core/retry';

const fakeSleep = (log: number[]) => async (ms: number) => { log.push(ms); };

test('eventually: true at once when the condition already holds, without waiting', async () => {
  const slept: number[] = [];
  assert.equal(await eventually(() => true, [100, 200], fakeSleep(slept)), true);
  assert.deepEqual(slept, []);
});

test('eventually: retries after each delay until the condition holds', async () => {
  const slept: number[] = [];
  let calls = 0;
  assert.equal(await eventually(() => ++calls >= 3, [100, 200, 400], fakeSleep(slept)), true);
  assert.deepEqual(slept, [100, 200]);
});

test('eventually: false when the condition never holds, after every delay was used', async () => {
  const slept: number[] = [];
  assert.equal(await eventually(() => false, [100, 200], fakeSleep(slept)), false);
  assert.deepEqual(slept, [100, 200]);
});

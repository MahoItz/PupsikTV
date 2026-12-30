import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(
  new URL('../script/admin.js', import.meta.url),
  'utf8'
);
const context = { parseDuration: Number };
vm.runInNewContext(
  source.slice(
    source.indexOf('function isUntimedPlan('),
    source.indexOf('function updatePlanSummary(')
  ),
  context
);
const { isUntimedPlan, suggestPlanStart } = context;

test('a date without a time remains distinct from an explicit midnight instant', () => {
  for (const value of [
    '2030-01-01',
    '2030-01-01T00:00',
    '2030-01-01T00:00:00',
  ]) {
    assert.equal(isUntimedPlan(value), true);
  }
  assert.equal(isUntimedPlan('2030-01-01T00:00:00.000Z'), false);
  assert.equal(isUntimedPlan('2030-01-01T00:00:00+03:00'), false);
});

test('the next screening includes the last film, break and rounding across New Year', () => {
  const now = new Date('2030-12-30T12:00Z');
  const orders = [
    { planDate: '2030-12-31T22:30Z', length: 114 },
    { planDate: '2030-12-31T19:00Z', length: 120 },
    { planDate: '2031-02-01T00:00', length: 120 },
  ];
  assert.equal(
    suggestPlanStart(orders, now).toISOString(),
    '2031-01-01T00:35:00.000Z'
  );
});

test('past or invalid entries cannot suggest a start before the current time', () => {
  const now = new Date('2030-01-31T23:59:01Z');
  const orders = [
    { planDate: '2030-01-30T09:00Z', length: 90 },
    { planDate: 'invalid', length: 100 },
  ];
  assert.equal(
    suggestPlanStart(orders, now).toISOString(),
    '2030-02-01T00:00:00.000Z'
  );
});

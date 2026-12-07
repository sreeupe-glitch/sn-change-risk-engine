const test = require('node:test');
const assert = require('node:assert/strict');
const { Engine } = require('../src/ChangeRiskEngine');
const fixtures = require('../data/sample_changes.json');

const low = { business_impact: 0, user_count: 0, backout_complexity: 0, tested_in_lower_env: 0, change_window_outside_hours: 0, prior_failures_on_ci: 0 };
const high = { business_impact: 3, user_count: 3, backout_complexity: 3, tested_in_lower_env: 3, change_window_outside_hours: 3, prior_failures_on_ci: 3 };

test('all-low answers score 0 and low', () => {
  const r = new Engine().score(low);
  assert.equal(r.score, 0);
  assert.equal(r.level, 'low');
  assert.deepEqual(r.drivers, []);
});

test('all-high answers score 100 and very_high', () => {
  const r = new Engine().score(high);
  assert.equal(r.score, 100);
  assert.equal(r.level, 'very_high');
});

test('emergency change is floored at high', () => {
  const r = new Engine().score(low, { type: 'emergency' });
  assert.equal(r.level, 'high');
  assert.ok(r.drivers.includes('emergency_change'));
});

test('missing or out-of-range answers throw clear errors', () => {
  assert.throws(() => new Engine().score({}), /Missing risk answer/);
  assert.throws(() => new Engine().score({ ...low, user_count: 7 }), /out of range/);
});

test('custom thresholds are respected', () => {
  const e = new Engine({ thresholds: { moderate: 1 } });
  assert.equal(e.score({ ...low, user_count: 1 }).level, 'moderate');
});

test('conflicts only on same CI with time overlap', () => {
  const e = new Engine();
  const c = { number: 'CHG0001', ci: 'ci-a', start: '2026-03-01T01:00:00Z', end: '2026-03-01T03:00:00Z' };
  const others = [
    { number: 'CHG0002', ci: 'ci-a', start: '2026-03-01T02:00:00Z', end: '2026-03-01T04:00:00Z' },
    { number: 'CHG0003', ci: 'ci-b', start: '2026-03-01T02:00:00Z', end: '2026-03-01T04:00:00Z' },
    { number: 'CHG0004', ci: 'ci-a', start: '2026-03-01T03:00:00Z', end: '2026-03-01T05:00:00Z' }
  ];
  assert.deepEqual(e.findConflicts(c, others), ['CHG0002']);
});

test('end before start is rejected', () => {
  assert.throws(() => new Engine().findConflicts({ number: 'X', ci: 'a', start: '2026-03-02', end: '2026-03-01' }, []), /after planned start/);
});

test('fixture file assesses end to end', () => {
  const e = new Engine();
  const results = fixtures.changes.map((c) => ({ n: c.number, ...e.assess(c, fixtures.changes, fixtures.blackouts) }));
  const byNum = Object.fromEntries(results.map((r) => [r.n, r]));
  assert.deepEqual(byNum.CHG9000101.blackouts, ['Holiday freeze']);
  assert.deepEqual(byNum.CHG9000102.conflicts, ['CHG9000103']);
  assert.equal(byNum.CHG9000104.cabRequired, false);
});

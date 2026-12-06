// Ported from rslib/src/scheduler/states/learning.rs tests, plus New cards.
// Anki's defaults_for_testing: default options, no fuzz.

const assert = require('assert');
const { internals } = require('../../../js/scheduler.js');

const ctx = (options) => internals.stateContext(null, options);
const learn = (remainingSteps) => ({ kind: 'learning', remainingSteps, scheduledSecs: 60 });
const next = (state, options) => internals.nextStates(state, ctx(options));

module.exports = async function () {
    for (const remaining of [1, 2]) {
        const s = next(learn(remaining));
        assert.deepStrictEqual(
            [s.again.kind, s.again.remainingSteps, s.again.scheduledSecs], ['learning', 2, 60],
            'again resets to the first step from remaining ' + remaining);
        assert.strictEqual(s.easy.kind, 'review', 'easy always graduates');
    }

    const noSteps = { learnSteps: [] };
    assert.strictEqual(next(learn(0), noSteps).again.scheduledDays, 1, 'again with no steps graduates');
    assert.strictEqual(next(learn(1), noSteps).hard.scheduledDays, 1, 'hard with no steps graduates');

    let s = next(learn(2));
    assert.deepStrictEqual([s.hard.remainingSteps, s.hard.scheduledSecs], [2, 330]);
    s = next(learn(1));
    assert.deepStrictEqual([s.hard.remainingSteps, s.hard.scheduledSecs], [1, 600]);

    s = next(learn(2));
    assert.deepStrictEqual([s.good.kind, s.good.remainingSteps, s.good.scheduledSecs], ['learning', 1, 600]);

    s = next(learn(1));
    assert.deepStrictEqual([s.good.kind, s.good.scheduledDays], ['review', 1]);
    assert.ok(s.easy.scheduledDays > s.good.scheduledDays);
    assert.strictEqual(s.easy.scheduledDays, 4);
    assert.strictEqual(s.easy.easeFactor, Math.fround(2.5));

    s = next({ kind: 'new', position: 0 });
    assert.deepStrictEqual([s.again.kind, s.again.remainingSteps, s.again.scheduledSecs], ['learning', 2, 60]);
    assert.deepStrictEqual([s.hard.remainingSteps, s.hard.scheduledSecs], [2, 330]);
    assert.deepStrictEqual([s.good.remainingSteps, s.good.scheduledSecs], [1, 600]);
    assert.deepStrictEqual([s.easy.kind, s.easy.scheduledDays], ['review', 4]);
};

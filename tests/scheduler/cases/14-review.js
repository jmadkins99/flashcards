// Ported from rslib/src/scheduler/states/review.rs tests (leeches excluded),
// plus the ease changes and lapses of a review answer.

const assert = require('assert');
const { internals } = require('../../../js/scheduler.js');

const f = Math.fround;
const reviewState = (fields) => Object.assign(
    { kind: 'review', scheduledDays: 1, elapsedDays: 1, easeFactor: f(1.3), lapses: 0 }, fields);

module.exports = async function () {
    let state = reviewState({});
    let ctx = internals.stateContext(f(0), {});
    assert.deepStrictEqual(internals.passingReviewIntervals(state, ctx), [2, 3, 4]);

    ctx = internals.stateContext(f(0), { intervalMultiplier: 0.1 });
    assert.deepStrictEqual(internals.passingReviewIntervals(state, ctx), [2, 3, 4]);
    ctx = internals.stateContext(f(0.99), { intervalMultiplier: 0.1 });
    assert.deepStrictEqual(internals.passingReviewIntervals(state, ctx), [2, 4, 6]);

    ctx = internals.stateContext(f(0.99), { intervalMultiplier: 10, maximumReviewInterval: 5 });
    assert.deepStrictEqual(internals.passingReviewIntervals(state, ctx), [5, 5, 5]);

    state = reviewState({ scheduledDays: 2, elapsedDays: 2 });
    ctx = internals.stateContext(f(0), { hardMultiplier: 0.1 });
    assert.deepStrictEqual(internals.passingReviewIntervals(state, ctx), [1, 3, 4]);

    state = reviewState({ scheduledDays: 10, elapsedDays: 10, easeFactor: f(2.5) });
    const s = internals.nextStates(state, internals.stateContext(null, {}));
    assert.deepStrictEqual([s.hard.scheduledDays, s.good.scheduledDays, s.easy.scheduledDays], [12, 25, 33]);
    assert.deepStrictEqual([s.hard.easeFactor, s.good.easeFactor, s.easy.easeFactor].map((e) => Math.round(e * 100)), [235, 250, 265]);
    assert.strictEqual(s.again.kind, 'relearning');
    assert.deepStrictEqual([s.again.review.lapses, s.again.review.scheduledDays], [1, 1]);
    assert.strictEqual(Math.round(s.again.review.easeFactor * 100), 230);

    state = reviewState({ easeFactor: f(1.35) });
    assert.strictEqual(internals.nextStates(state, internals.stateContext(null, {})).again.review.easeFactor, f(1.3), 'ease floors at 1.3');
    assert.strictEqual(internals.nextStates(state, internals.stateContext(null, { relearnSteps: [] })).again.kind, 'review');
};

// Ported from the non-FSRS tests in rslib/src/scheduler/states/relearning.rs.

const assert = require('assert');
const { internals } = require('../../../js/scheduler.js');

const f = Math.fround;
const review = { kind: 'review', scheduledDays: 3, elapsedDays: 3, easeFactor: f(2.5), lapses: 1 };
const relearn = (remainingSteps) => ({
    kind: 'relearning',
    learning: { remainingSteps, scheduledSecs: 600 },
    review,
});
const next = (state, options) => internals.nextStates(state, internals.stateContext(null, options));

module.exports = async function () {
    let s = next(relearn(1));
    assert.strictEqual(s.again.kind, 'relearning');
    assert.strictEqual(s.again.review.scheduledDays, 1, 'lapse penalty takes 3 days down to 1');
    assert.strictEqual(s.hard.kind, 'relearning');
    assert.strictEqual(s.hard.learning.remainingSteps, 1, 'hard keeps the step');
    assert.strictEqual(s.hard.learning.scheduledSecs, 900);
    assert.strictEqual(s.good.kind, 'review', 'good from the last step graduates');
    assert.strictEqual(s.easy.kind, 'review');
    assert.strictEqual(s.easy.scheduledDays, 4, 'easy is the old interval plus a day');

    const none = { relearnSteps: [] };
    s = next(relearn(1), none);
    assert.strictEqual(s.again.kind, 'review');
    assert.strictEqual(s.hard.kind, 'review');

    const two = { relearnSteps: [5, 10] };
    s = next(relearn(1), two);
    assert.strictEqual(s.again.learning.remainingSteps, 2, 'again resets to the first step');
    assert.strictEqual(s.hard.learning.remainingSteps, 1, 'hard keeps the step');

    s = next(relearn(2), two);
    assert.strictEqual(s.good.kind, 'relearning', 'good from a non-last step stays');
    assert.strictEqual(s.good.learning.remainingSteps, 1, 'good advances the step');
};

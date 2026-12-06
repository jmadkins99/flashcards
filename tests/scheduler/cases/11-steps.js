// Ported from rslib/src/scheduler/states/steps.rs tests.

const assert = require('assert');
const { internals } = require('../../../js/scheduler.js');

const DAY = 86400;

function assertDelays(steps, remaining, again, hard, good) {
    const s = internals.learningSteps(steps);
    assert.strictEqual(s.againDelaySecsLearn(), again, 'again ' + steps);
    assert.strictEqual(s.hardDelaySecs(remaining), hard, 'hard ' + steps + ' ' + remaining);
    assert.strictEqual(s.goodDelaySecs(remaining), good, 'good ' + steps + ' ' + remaining);
}

module.exports = async function () {
    // if no other step, hard delay is 50% above again secs
    assertDelays([10], 1, 600, 900, null);
    // but at most one day more than again secs
    assertDelays([3 * DAY / 60], 1, 3 * DAY, 4 * DAY, null);

    assertDelays([1, 10], 2, 60, 330, 600);
    assertDelays([1, 10], 1, 60, 600, null);

    assertDelays([1, 10, 100], 3, 60, 330, 600);
    assertDelays([1, 10, 100], 2, 60, 600, 6000);
    assertDelays([1, 10, 100], 1, 60, 6000, null);

    assert.strictEqual(internals.maybeRoundInDays(DAY - 1), DAY - 1);
    assert.strictEqual(internals.maybeRoundInDays(1.5 * DAY), 2 * DAY);
};

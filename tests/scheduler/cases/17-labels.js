// Interval labels in Anki's answer-button format (rslib/src/scheduler/timespan.rs).

const assert = require('assert');
const Scheduler = require('../../../js/scheduler.js');

const { internals } = Scheduler;
const f = Math.fround;
const MONTH = f(f(365 * 86400) / 12);
const NOW = Date.UTC(2024, 0, 10, 12, 0, 0);
const OPTS = { minutesWest: 0, fuzz: false };
const labels = (card) => {
    const i = Scheduler.nextIntervals(card, NOW, OPTS);
    return [i.again.label, i.hard.label, i.good.label, i.easy.label];
};

module.exports = async function () {
    assert.strictEqual(internals.answerButtonTime(30), '30s');
    assert.strictEqual(internals.answerButtonTime(70), '1m');
    assert.strictEqual(internals.answerButtonTime(f(f(1.1) * MONTH)), '1.1mo');
    assert.strictEqual(internals.answerButtonTime(7200), '2h');
    assert.strictEqual(internals.answerButtonTime(5400), '1.5h');
    assert.strictEqual(internals.answerButtonTime(86400 * 4), '4d');
    assert.strictEqual(internals.answerButtonTime(86400 * 365), '1y');
    assert.strictEqual(internals.answerButtonTime(86400 * 365 * 1.5), '1.5y');

    assert.strictEqual(internals.answerButtonTimeCollapsible(0, 1200), '(end)');
    assert.strictEqual(internals.answerButtonTimeCollapsible(600, 1200), '<10m');
    assert.strictEqual(internals.answerButtonTimeCollapsible(1200, 1200), '20m');

    assert.deepStrictEqual(labels(Scheduler.newCard(1, 0)), ['<1m', '<6m', '<10m', '4d']);

    const learning = { id: 1, type: 1, queue: 1, due: 0, interval: 0, easeFactor: 0, reps: 1, lapses: 0, remainingSteps: 1 };
    assert.deepStrictEqual(labels(learning), ['<1m', '<10m', '1d', '4d']);

    const today = Math.floor(NOW / 86400000);
    const review = { id: 1, type: 2, queue: 2, due: today, interval: 10, easeFactor: 2500, reps: 5, lapses: 0, remainingSteps: 0 };
    assert.deepStrictEqual(labels(review), ['<10m', '12d', '25d', '1.1mo']);

    const relearn = { id: 1, type: 3, queue: 1, due: 0, interval: 3, easeFactor: 2500, reps: 5, lapses: 1, remainingSteps: 1 };
    assert.deepStrictEqual(labels(relearn), ['<10m', '<15m', '3d', '4d']);

    // Answering within 10 minutes of the rollover turns a step into days.
    const nearRollover = Date.UTC(2024, 0, 10, 3, 55, 0);
    const i = Scheduler.nextIntervals(Scheduler.newCard(1, 0), nearRollover, OPTS);
    assert.strictEqual(i.good.label, '1d');
};

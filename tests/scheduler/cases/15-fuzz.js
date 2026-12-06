// Fuzz: Anki's with_review_fuzz test table (rslib/src/scheduler/states/fuzz.rs),
// plus the properties Anki's tests can't reach because it disables fuzz under
// cfg!(test): ranges, repeatability and the seed taken from the Card.

const assert = require('assert');
const Scheduler = require('../../../js/scheduler.js');
const { internals } = Scheduler;

const f = Math.fround;
const NOW = Date.UTC(2024, 0, 10, 12, 0, 0);
const OPTS = { minutesWest: 0 };

function lowerMiddleUpper(interval, minimum, maximum, lower, middle, upper) {
    const at = (factor) => internals.withReviewFuzz(f(factor), f(interval), minimum, maximum);
    assert.deepStrictEqual([at(0), at(0.5), at(0.99)], [lower, middle, upper],
        `interval ${interval} in ${minimum}..${maximum}`);
}

function reviewCard(id, reps) {
    return { id, type: 2, queue: 2, due: Math.floor(NOW / 86400000), interval: 10, easeFactor: 2500, reps, lapses: 0, remainingSteps: 0 };
}

module.exports = async function () {
    const noFuzz = (interval, min, max) => internals.withReviewFuzz(null, f(interval), min, max);
    assert.strictEqual(noFuzz(1.5, 1, 100), 2);
    assert.strictEqual(noFuzz(0.1, 1, 100), 1);
    assert.strictEqual(noFuzz(101, 1, 100), 100);

    lowerMiddleUpper(1.0, 1, 1000, 1, 1, 1);
    lowerMiddleUpper(2.49, 1, 1000, 2, 2, 2);
    lowerMiddleUpper(2.5, 1, 1000, 2, 3, 4);
    lowerMiddleUpper(7.0, 1, 1000, 5, 7, 9);
    lowerMiddleUpper(17.0, 1, 1000, 14, 17, 20);
    lowerMiddleUpper(37.0, 1, 1000, 33, 37, 41);
    lowerMiddleUpper(2.0, 2, 1000, 2, 2, 2);
    lowerMiddleUpper(2.0, 3, 1000, 3, 4, 4);
    lowerMiddleUpper(2.0, 3, 3, 3, 3, 3);
    lowerMiddleUpper(6.9, 3, 1000, 5, 7, 9);
    lowerMiddleUpper(7.0, 3, 1000, 5, 7, 9);
    lowerMiddleUpper(7.1, 3, 1000, 5, 7, 9);
    lowerMiddleUpper(19.9, 3, 1000, 17, 20, 23);
    lowerMiddleUpper(20.0, 3, 1000, 17, 20, 23);
    lowerMiddleUpper(20.1, 3, 1000, 17, 20, 23);
    lowerMiddleUpper(100.0, 101, 1000, 101, 105, 108);
    lowerMiddleUpper(100.0, 1, 99, 92, 96, 99);
    lowerMiddleUpper(100.0, 97, 103, 97, 100, 103);

    lowerMiddleUpper(5.0, 1, 1000, 4, 5, 6);
    lowerMiddleUpper(15.0, 1, 1000, 13, 15, 17);
    lowerMiddleUpper(30.0, 1, 1000, 27, 30, 33);

    internals.constrainedFuzzBounds(f(1), 3, 2);

    // A review interval of 10 answered Good (ease 2.5) is 25 days, fuzzed 22..28.
    const seen = new Set();
    for (let id = 1; id <= 300; id++) {
        const out = Scheduler.answerCard(reviewCard(id, 5), Scheduler.Grade.Good, NOW, OPTS);
        assert.ok(out.interval >= 22 && out.interval <= 28, 'fuzzed interval ' + out.interval);
        seen.add(out.interval);
    }
    assert.ok(seen.has(22) && seen.has(28) && seen.size === 7, 'fuzz covers the whole range: ' + [...seen]);

    const once = Scheduler.answerCard(reviewCard(77, 5), Scheduler.Grade.Good, NOW, OPTS);
    assert.deepStrictEqual(Scheduler.answerCard(reviewCard(77, 5), Scheduler.Grade.Good, NOW + 3600000, OPTS), once,
        'the same Card fuzzes the same way');

    // The seed is card.id + reps; card 70 at 7 reps matches card 77 at 0 reps.
    const sameSeed = [reviewCard(70, 7), reviewCard(77, 0), reviewCard(60, 17)]
        .map((c) => Scheduler.answerCard(c, Scheduler.Grade.Good, NOW, OPTS).interval);
    assert.strictEqual(new Set(sameSeed).size, 1, 'equal id + reps gives equal fuzz');
    const expected = internals.nextStates(
        { kind: 'review', scheduledDays: 10, elapsedDays: 0, easeFactor: f(2.5), lapses: 0 },
        internals.stateContext(internals.randomUnitF32(77n), {})).good.scheduledDays;
    assert.strictEqual(sameSeed[0], expected, 'the factor comes from StdRng seeded with id + reps');
    assert.strictEqual(internals.fuzzSeed({ id: 2n ** 64n - 1n, reps: 2 }), 1n, 'the seed wraps at u64');

    // A 10 minute learning step is fuzzed by up to 25%, at most 5 minutes: 600..749 seconds.
    const dues = new Set();
    for (let id = 1; id <= 300; id++) {
        const card = Scheduler.newCard(id, 0);
        const out = Scheduler.answerCard(Object.assign(card, { type: 1, queue: 1, remainingSteps: 1 }), Scheduler.Grade.Hard, NOW, OPTS);
        const wait = out.due - Math.floor(NOW / 1000);
        assert.ok(wait >= 600 && wait < 750, 'learning step fuzz ' + wait);
        dues.add(wait);
    }
    assert.ok(dues.size > 50, 'learning step fuzz spreads out');
    const first = Scheduler.answerCard(Scheduler.newCard(5, 0), Scheduler.Grade.Again, NOW, OPTS);
    assert.ok(first.due - Math.floor(NOW / 1000) >= 60 && first.due - Math.floor(NOW / 1000) < 75, 'a 1 minute step gets up to 15 seconds');
};

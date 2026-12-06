// Ported from state_application in rslib/src/scheduler/answering/mod.rs:
// a Card answered through new, learning, review, lapse and relearning.
// Fuzz is off, as Anki turns it off under cfg!(test).

const assert = require('assert');
const Scheduler = require('../../../js/scheduler.js');

const { Grade, CardType, CardQueue } = Scheduler;
const NOW = Date.UTC(2024, 0, 10, 12, 0, 0);
const TODAY = Math.floor(NOW / 86400000);
const OPTS = { minutesWest: 0, fuzz: false };

// Make the card due now, like Anki's `update cards set due=0`.
function due(card) {
    return Object.assign({}, card, { due: card.queue === CardQueue.Learn ? Math.floor(NOW / 1000) : TODAY });
}

module.exports = async function () {
    let card = Scheduler.newCard(1, 0);

    card = Scheduler.answerCard(card, Grade.Again, NOW, OPTS);
    assert.deepStrictEqual([card.queue, card.type, card.remainingSteps, card.reps], [CardQueue.Learn, CardType.Learn, 2, 1]);
    assert.strictEqual(card.due, Math.floor(NOW / 1000) + 60);

    card = Scheduler.answerCard(due(card), Grade.Good, NOW, OPTS);
    assert.deepStrictEqual([card.queue, card.remainingSteps], [CardQueue.Learn, 1]);
    assert.strictEqual(card.due, Math.floor(NOW / 1000) + 600);

    card = Scheduler.answerCard(due(card), Grade.Good, NOW, OPTS);
    assert.deepStrictEqual([card.queue, card.type, card.interval, card.remainingSteps], [CardQueue.Review, CardType.Review, 1, 0]);
    assert.strictEqual(card.due, TODAY + 1);
    assert.strictEqual(card.easeFactor, 2500);

    card = Scheduler.answerCard(due(card), Grade.Easy, NOW, OPTS);
    assert.deepStrictEqual([card.queue, card.interval, card.easeFactor], [CardQueue.Review, 4, 2650]);

    card = Scheduler.answerCard(due(card), Grade.Again, NOW, OPTS);
    assert.deepStrictEqual(
        [card.queue, card.type, card.interval, card.easeFactor, card.lapses],
        [CardQueue.Learn, CardType.Relearn, 1, 2450, 1]);

    card = Scheduler.answerCard(due(card), Grade.Again, NOW, OPTS);
    assert.deepStrictEqual([card.queue, card.type, card.lapses], [CardQueue.Learn, CardType.Relearn, 1]);

    card = Scheduler.answerCard(due(card), Grade.Good, NOW, OPTS);
    assert.deepStrictEqual([card.queue, card.type, card.interval, card.lapses, card.easeFactor], [CardQueue.Review, CardType.Review, 1, 1, 2450]);
    assert.strictEqual(card.reps, 7);

    const input = Scheduler.newCard(2, 0);
    Scheduler.answerCard(input, Grade.Good, NOW, OPTS);
    assert.deepStrictEqual(input, Scheduler.newCard(2, 0), 'answering leaves the original Card alone');
};

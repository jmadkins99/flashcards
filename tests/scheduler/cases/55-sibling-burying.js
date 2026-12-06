// Once one of a Word's two Cards is studied on a Study day, its Sibling is buried until the next
// Study day (new and review); interday learning Siblings stay. Grading returns what #7 stores and
// what #8's Undo writes back.

const assert = require('assert');
const H = require('../queue-helpers.js');

module.exports = async function () {
    const { Scheduler, CardQueue } = H;
    const word = H.newCard(1, 0, 0);
    const def = H.newCard(1, 1, 0);
    const other = H.newCard(2, 0, 1);

    // Gathering: only one Card of a new Word is offered
    assert.deepStrictEqual(H.ids(H.build(H.deck([word, def, other]))), [word.id, other.id]);

    // A new Sibling of a new Card is buried when the new Card is studied
    const reviewSibling = def;
    const deck = H.deck([word, def, other]);
    const before = JSON.stringify(deck);
    const result = Scheduler.gradeCard(deck.cards, deck.history, word.id, H.Grade.Easy, H.NOW, H.OPTS);
    assert.strictEqual(result.cards[0].id, word.id);
    assert.deepStrictEqual(result.cards.slice(1).map((c) => [c.id, c.queue]), [[reviewSibling.id, CardQueue.SchedBuried]]);
    assert.deepStrictEqual(result.history, { day: H.TODAY, newStudied: 1, reviewStudied: 0 });
    assert.strictEqual(JSON.stringify(deck), before, 'grading does not mutate its input');

    // Undo restores the Cards and history exactly
    assert.deepStrictEqual(result.undo.cards, [word, reviewSibling]);
    assert.strictEqual(result.undo.history, null);

    H.apply(deck, result);
    assert.ok(!H.ids(H.build(deck)).includes(reviewSibling.id), 'buried Sibling is not offered today');
    assert.strictEqual(H.counts(H.build(deck))[0], 1);

    // The next Study day it is back, and the day's counts start from zero
    const tomorrow = H.NOW + 86400000;
    const next = H.build(deck, undefined, tomorrow);
    assert.ok(H.ids(next).includes(reviewSibling.id));

    // Grading a review buries a new Sibling; an interday learning Sibling is never buried
    const rev = H.reviewCard(7, 0, H.TODAY - 1);
    const newSib = H.newCard(7, 1, 3);
    const learnSib = H.dayLearningCard(7, 1, H.TODAY - 1);
    const g1 = Scheduler.gradeCard([rev, newSib], null, rev.id, H.Grade.Good, H.NOW, H.OPTS);
    assert.deepStrictEqual(g1.cards.map((c) => c.queue)[1], CardQueue.SchedBuried);
    assert.deepStrictEqual(g1.history, { day: H.TODAY, newStudied: 0, reviewStudied: 1 });
    const g2 = Scheduler.gradeCard([rev, learnSib], null, rev.id, H.Grade.Good, H.NOW, H.OPTS);
    assert.strictEqual(g2.cards.length, 1);

    // Studying through a Deck: both Cards of a Word never both appear in one Study day
    const state = H.deck([H.newCard(9, 0, 0), H.newCard(9, 1, 0)]);
    H.gradeTop(state, H.Grade.Easy);
    assert.strictEqual(H.build(state).entries.filter((e) => e.kind === 'new').length, 0);
    const day2 = H.build(state, undefined, tomorrow);
    assert.strictEqual(H.counts(day2)[0], 1);
};

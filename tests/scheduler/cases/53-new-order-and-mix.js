// New Cards gathered by position and sorted by card type then gathered order; new and
// interday learning Cards mixed with reviews as stock Anki mixes them
// (ports builder tests new_queue_building and sorting by Template).

const assert = require('assert');
const H = require('../queue-helpers.js');

module.exports = async function () {
    // Positions 0..2 for Words 0..2, Word card (ord 0) and Definition card (ord 1) each.
    const cards = [];
    for (let w = 0; w < 3; w++) { cards.push(H.newCard(w, 1, w)); cards.push(H.newCard(w, 0, w)); }
    const byId = new Map(cards.map((c) => [c.id, c]));
    const order = (queue) => H.ids(queue).map((id) => [byId.get(id).wordId, byId.get(id).ord]);

    // With Sibling burying off, template sort puts every Word card before every Definition card,
    // each group in gathered (position) order.
    assert.deepStrictEqual(order(H.build(H.deck(cards), { buryNew: false })),
        [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]);

    // With burying on (the default), one Card per Word is offered, the Word card first gathered.
    assert.deepStrictEqual(order(H.build(H.deck(cards))), [[0, 0], [1, 0], [2, 0]]);

    // Reviews and new Cards mix as stock Anki: new interspersed among the reviews
    const reviews = [0, 1].map((w) => H.reviewCard(100 + w, 0, H.TODAY - 1));
    const news = [0, 1, 2, 3].map((w) => H.newCard(200 + w, 0, w));
    const kinds = (config) => H.build(H.deck(reviews.concat(news)), config).entries.map((e) => e.kind[0]).join('');
    assert.strictEqual(kinds(), 'nrnnrn');
    assert.strictEqual(kinds({ newMix: H.Scheduler.ReviewMix.AfterReviews }), 'rrnnnn');
    assert.strictEqual(kinds({ newMix: H.Scheduler.ReviewMix.BeforeReviews }), 'nnnnrr');

    // Interday learning mixed with reviews the same way
    const day = [0, 1, 2, 3].map((w) => H.dayLearningCard(300 + w, 0, H.TODAY - 1));
    const q = H.build(H.deck(reviews.concat(day)));
    assert.strictEqual(q.entries.map((e) => e.kind[0]).join(''), 'lrllrl');
    assert.deepStrictEqual(H.counts(q), [0, 4, 2]);
};

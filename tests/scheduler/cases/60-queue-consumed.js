// A built queue is consumed by answering, not rebuilt: the new/review mix keeps its
// shape and the counts fall by one per answer (ports queue/main.rs pop_main and
// queue/mod.rs update_queues_after_answering_card).

const assert = require('assert');
const H = require('../queue-helpers.js');

module.exports = async function () {
    const reviews = [0, 1].map((w) => H.reviewCard(100 + w, 0, H.TODAY - 1));
    const news = [0, 1, 2, 3].map((w) => H.newCard(200 + w, 0, w));
    const state = H.deck(reviews.concat(news));
    const kinds = (q) => q.entries.map((e) => e.kind[0]).join('');

    let queue = H.build(state);
    assert.strictEqual(kinds(queue), 'nrnnrn');
    const expected = ['rnnrn', 'nnrn', 'nrn', 'rn', 'n', ''];
    for (const rest of expected) {
        queue = H.gradeQueued(state, queue, H.Grade.Easy);
        assert.strictEqual(kinds(queue), rest, 'the queue left after an answer is the old queue minus its top');
    }
    assert.deepStrictEqual(H.counts(queue), [0, 0, 0]);

    // Counts fall by the answered Card's kind only
    const again = H.deck(reviews.concat(news));
    const q1 = H.gradeQueued(again, H.build(again), H.Grade.Easy);
    assert.deepStrictEqual(H.counts(q1), [3, 0, 2]);
};

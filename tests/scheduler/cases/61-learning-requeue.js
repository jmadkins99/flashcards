// A learning Card answered again goes back into the intraday queue, and does not come
// straight back while another Card can be shown first (ports learning.rs
// requeue_learning_entry).

const assert = require('assert');
const H = require('../queue-helpers.js');

module.exports = async function () {
    // Main queue empty: the Card due again soon is placed one second behind the next
    // learning Card, which is due later than it would be.
    const a = H.learningCard(1, 0, H.NOW_SECS - 60);
    const b = H.learningCard(2, 0, H.NOW_SECS + 400);
    const alone = H.deck([a, b]);
    const queue = H.build(alone);
    assert.deepStrictEqual(H.ids(queue), [a.id, b.id]);
    const left = H.gradeQueued(alone, queue, H.Grade.Again);
    const answered = alone.cards.find((c) => c.id === a.id);
    assert.ok(answered.due < b.due, 'the answered Card is due before b, so only the requeue puts it behind');
    assert.deepStrictEqual(H.ids(left), [b.id, a.id]);
    assert.deepStrictEqual(H.counts(left), [0, 2, 0]);

    // Something else in the main queue: the Card keeps its own place in the learning queue
    const review = H.reviewCard(3, 0, H.TODAY - 1);
    const busy = H.deck([a, b, review].map((c) => Object.assign({}, c)));
    const busyLeft = H.gradeQueued(busy, H.build(busy), H.Grade.Again);
    assert.deepStrictEqual(H.ids(busyLeft), [review.id, a.id, b.id]);
};

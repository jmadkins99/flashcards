// Learning Cards due within the 20-minute learn-ahead are offered once nothing else is left
// (ports learning.rs ordering and the counts of builder/mod.rs).

const assert = require('assert');
const H = require('../queue-helpers.js');

module.exports = async function () {
    const due = H.learningCard(1, 0, H.NOW_SECS - 60);
    const soon = H.learningCard(2, 0, H.NOW_SECS + 600);
    const later = H.learningCard(3, 0, H.NOW_SECS + 1300);
    const review = H.reviewCard(4, 0, H.TODAY - 1);
    const news = H.newCard(5, 0, 0);

    const q = H.build(H.deck([soon, later, news, review, due]));
    assert.deepStrictEqual(H.ids(q), [due.id, review.id, news.id, soon.id]);
    assert.deepStrictEqual(H.counts(q), [1, 2, 1], 'learn-ahead Cards count as Learning, ones past 20 minutes do not');

    // Nothing else left: the ahead card is the top
    assert.deepStrictEqual(H.ids(H.build(H.deck([soon, later]))), [soon.id]);

    // Brand-new learning cards (reps 0) sort after others
    const fresh = H.learningCard(6, 0, H.NOW_SECS - 500, 0);
    assert.deepStrictEqual(H.ids(H.build(H.deck([fresh, due]))), [due.id, fresh.id]);
};

// At most 20 new and 200 reviews per Deck per Study day, counted as Anki counts
// (ports builder/mod.rs: should_build_empty_queue_if_limit_is_reached, new_queue_building,
// new_cards_may_ignore_review_limit, reviews_dont_affect_new_limit_before_review_limit_is_reached,
// and answering new_limited_by_reviews).

const assert = require('assert');
const H = require('../queue-helpers.js');

const newWords = (n) => Array.from({ length: n }, (_, i) => H.newCard(i, 0, i));
const dueWords = (n, from = 5000) => Array.from({ length: n }, (_, i) => H.reviewCard(from + i, 0, H.TODAY - 1));

module.exports = async function () {
    // 25 new Cards: 20 offered
    assert.deepStrictEqual(H.counts(H.build(H.deck(newWords(25)))), [20, 0, 0]);

    // 250 due reviews: 200 offered
    assert.deepStrictEqual(H.counts(H.build(H.deck(dueWords(250)))), [0, 0, 200]);

    // Limits already reached today: empty queue
    const today = { day: H.TODAY, newStudied: 20, reviewStudied: 0 };
    assert.deepStrictEqual(H.counts(H.build(H.deck(newWords(5), today))), [0, 0, 0]);
    const reviewed = { day: H.TODAY, newStudied: 0, reviewStudied: 200 };
    const full = H.build(H.deck(newWords(5).concat(dueWords(5)), reviewed));
    assert.deepStrictEqual(H.counts(full), [0, 0, 0]);
    assert.strictEqual(full.entries.length, 0);

    // A history from an earlier Study day counts for nothing
    const stale = { day: H.TODAY - 1, newStudied: 20, reviewStudied: 200 };
    assert.deepStrictEqual(H.counts(H.build(H.deck(newWords(25), stale))), [20, 0, 0]);

    // Reviews don't touch the new limit until the review limit is nearly used
    assert.deepStrictEqual(H.counts(H.build(H.deck(newWords(30).concat(dueWords(100))))), [20, 0, 100]);
    // New Cards count against the review limit: 190 reviews leave room for 10 new
    assert.deepStrictEqual(H.counts(H.build(H.deck(newWords(30).concat(dueWords(190))))), [10, 0, 190]);
    // ...and 200 reviews leave none
    assert.deepStrictEqual(H.counts(H.build(H.deck(newWords(30).concat(dueWords(250))))), [0, 0, 200]);

    // Studied Cards eat both limits, and reviews fill the review limit first
    const studied = { day: H.TODAY, newStudied: 5, reviewStudied: 190 };
    assert.deepStrictEqual(H.counts(H.build(H.deck(newWords(30).concat(dueWords(3)), studied))), [2, 0, 3]);

    // new_limited_by_reviews: a limit of 3 reviews gives 2 reviews and 1 new Card, new first
    const config = { reviewsPerDay: 3, newMix: H.Scheduler.ReviewMix.BeforeReviews };
    const state = H.deck(newWords(2).concat(dueWords(2)));
    assert.deepStrictEqual(H.counts(H.build(state, config)), [1, 0, 2]);
    H.gradeTop(state, H.Grade.Good, config);
    assert.deepStrictEqual(H.counts(H.build(state, config)), [0, 1, 2]);
    H.gradeTop(state, H.Grade.Good, config);
    assert.deepStrictEqual(H.counts(H.build(state, config)), [0, 1, 1]);
    H.gradeTop(state, H.Grade.Good, config);
    assert.deepStrictEqual(H.counts(H.build(state, config)), [0, 1, 0]);
    H.gradeTop(state, H.Grade.Good, config);
    assert.deepStrictEqual(H.counts(H.build(state, config)), [0, 0, 0]);
};

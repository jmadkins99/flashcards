// Anki's load balancer (states/load_balancer.rs; it has no Rust tests of its own): review
// intervals of 90 days or less are steered to quiet days and away from a Sibling's due day,
// with the fuzz seed as Anki sets it. A Deck plays the preset.

const assert = require('assert');
const H = require('../queue-helpers.js');

const OPTS = { minutesWest: 0 };

function busyDeck(quietDays, wordId) {
    const cards = [];
    for (let d = 1; d < 99; d++) {
        if (quietDays.includes(d)) continue;
        for (let n = 0; n < 30; n++) cards.push(H.reviewCard(1000 + d * 100 + n, 0, H.TODAY + d));
    }
    if (wordId !== undefined) {
        cards.push(H.reviewCard(wordId, 1, H.TODAY + quietDays[0]));
        cards.push(H.reviewCard(wordId + 1, 0, H.TODAY + quietDays[1]));
    }
    return cards;
}

const answerDue = (card, balancer) => {
    const answered = H.Scheduler.answerCard(card, H.Grade.Good, H.NOW, Object.assign({ balancer }, OPTS));
    return answered.due - H.TODAY;
};

module.exports = async function () {
    const { Scheduler } = H;

    // Nothing due in the coming days: the balancer has no say, plain fuzz applies
    assert.strictEqual(Scheduler.buildBalancer([], H.NOW, OPTS).findInterval(10, 8, 12, 1n, 1), null);

    const quiet = 26;
    const balancer = Scheduler.buildBalancer(busyDeck([quiet]), H.NOW, OPTS);
    const probe = (id) => H.reviewCard(5000 + id, 0, H.TODAY, 10);

    // The only empty day in the fuzz range is the one chosen, every time
    const balanced = Array.from({ length: 20 }, (_, i) => answerDue(probe(i), balancer));
    assert.deepStrictEqual([...new Set(balanced)], [quiet]);

    // Without the balancer the same Cards spread over the fuzz range
    const plain = new Set(Array.from({ length: 20 }, (_, i) => answerDue(probe(i), null)));
    assert.ok(plain.size > 2, 'plain fuzz spreads');

    // Fuzz off: the balancer is inert
    const off = H.Scheduler.answerCard(probe(1), H.Grade.Good, H.NOW, { minutesWest: 0, fuzz: false, balancer });
    assert.notStrictEqual(off.due - H.TODAY, quiet);

    // Intervals over 90 days skip the balancer
    assert.strictEqual(balancer.findInterval(120, 110, 130, 1n, 1), null);
    assert.strictEqual(balancer.findInterval(91, 89, 93, 1n, 1), null);

    // A Sibling due on a day makes that day and its neighbours less likely: with two days holding
    // one Card each, the one holding the Sibling is avoided
    const sibling = 777;
    const two = Scheduler.buildBalancer(busyDeck([quiet, quiet + 2], sibling), H.NOW, OPTS);
    const choices = Array.from({ length: 20 }, (_, i) => {
        const card = Object.assign(probe(i), { wordId: sibling });
        return answerDue(card, two);
    });
    assert.ok(choices.filter((d) => d === quiet + 2).length > 10, 'Sibling day is avoided: ' + choices.join());
};

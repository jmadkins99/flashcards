// Shared by the queue cases: a fixed clock and small builders for a Deck's Cards.
// (Not in cases/, which run.js treats as one case per file.)

const Scheduler = require('../../js/scheduler.js');

const { CardQueue, CardType, Grade } = Scheduler;
const NOW = Date.UTC(2024, 0, 10, 12, 0, 0);
const NOW_SECS = NOW / 1000;
const TODAY = Math.floor(NOW / 86400000);
const OPTS = { minutesWest: 0, fuzz: false };

let nextId = 1000;

// A new Card at a Word's position; ord 0 is the Word card, 1 the Definition card.
function newCard(wordId, ord, position) {
    return Object.assign(Scheduler.newCard(nextId++, position), { wordId, ord, mod: 0 });
}

// A review Card due on `due` (a Study day).
function reviewCard(wordId, ord, due, interval = 10) {
    return {
        id: nextId++, wordId, ord, mod: 0, type: CardType.Review, queue: CardQueue.Review,
        due, interval, easeFactor: 2500, reps: 3, lapses: 0, remainingSteps: 0,
    };
}

// An interday learning Card (relearning on a day number) due on `due`.
function dayLearningCard(wordId, ord, due) {
    return Object.assign(reviewCard(wordId, ord, due), { type: CardType.Relearn, queue: CardQueue.DayLearn });
}

// An intraday learning Card due at epoch second `due`.
function learningCard(wordId, ord, due, reps = 1) {
    return {
        id: nextId++, wordId, ord, mod: 0, type: CardType.Learn, queue: CardQueue.Learn,
        due, interval: 0, easeFactor: 0, reps, lapses: 0, remainingSteps: 2,
    };
}

const ids = (queue) => queue.entries.map((e) => e.id);
const counts = (queue) => [queue.counts.new, queue.counts.learning, queue.counts.due];

// A Deck being studied: Cards plus the Study day's history.
function deck(cards, history = null) { return { cards, history }; }

function build(state, config, now = NOW) {
    return Scheduler.buildQueue(state.cards, state.history, now, { minutesWest: 0, config });
}

// Grade the Card at the top of the queue; returns the graded Card's id.
function gradeTop(state, grade, config, now = NOW) {
    const top = build(state, config, now).entries[0];
    const result = Scheduler.gradeCard(state.cards, state.history, top.id, grade, now, OPTS);
    apply(state, result);
    return top.id;
}

// Grade the top of an already built queue and consume it as the app does (no rebuild);
// returns the queue left.
function gradeQueued(state, queue, grade, now = NOW) {
    const result = Scheduler.gradeCard(state.cards, state.history, queue.entries[0].id, grade, now, OPTS);
    apply(state, result);
    return Scheduler.answerQueue(queue, result.cards[0], now);
}

function apply(state, result) {
    const byId = new Map(result.cards.map((c) => [String(c.id), c]));
    state.cards = state.cards.map((c) => byId.get(String(c.id)) || c);
    state.history = result.history;
}

module.exports = {
    Scheduler, CardQueue, CardType, Grade, NOW, NOW_SECS, TODAY, OPTS,
    newCard, reviewCard, dayLearningCard, learningCard, ids, counts, deck, build, gradeTop, gradeQueued, apply,
};

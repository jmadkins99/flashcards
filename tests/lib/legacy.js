// Local data in the shape the app saved when it fetched Definitions from a
// dictionary: a Deck of two done Words (alpha one Graded, beta new), a Word
// still waiting on its Definition and a Failed word. Call before page.goto.
const LEGACY_CARDS = [
    { id: '10000000000000000010', wordId: 'a', ord: 0, type: 2, queue: 2, due: 20500, interval: 9, easeFactor: 2300,
        reps: 3, lapses: 1, remainingSteps: 0, modified: 5000 },
    { id: '10000000000000000011', wordId: 'a', ord: 1, type: 0, queue: 0, due: 0, interval: 0, easeFactor: 0,
        reps: 0, lapses: 0, remainingSteps: 0, modified: 1000 },
    { id: '10000000000000000020', wordId: 'b', ord: 0, type: 0, queue: 0, due: 1, interval: 0, easeFactor: 0,
        reps: 0, lapses: 0, remainingSteps: 0, modified: 1000 },
    { id: '10000000000000000021', wordId: 'b', ord: 1, type: 0, queue: 0, due: 1, interval: 0, easeFactor: 0,
        reps: 0, lapses: 0, remainingSteps: 0, modified: 1000 },
    // A Card that synced in for a Word still waiting on its Definition.
    { id: '10000000000000000030', wordId: 'w', ord: 0, type: 0, queue: 0, due: 2, interval: 0, easeFactor: 0,
        reps: 0, lapses: 0, remainingSteps: 0, modified: 1000 },
];

function seedLegacy(page) {
    return page.evaluateOnNewDocument((cards) => {
        if (localStorage.getItem('flashcards-local:decks')) return;
        const word = (id, text, definition, fetchStatus, position) =>
            ({ id, deckId: 'old', text, definition, fetchStatus, position, modified: 1000 });
        localStorage.setItem('flashcards-local:decks', JSON.stringify([{ id: 'old', name: 'Old', nextPosition: 4 }]));
        localStorage.setItem('flashcards-local:words', JSON.stringify([
            word('a', 'alpha', 'n. first letter', 'done', 0), word('b', 'beta', 'n. second letter', 'done', 1),
            word('w', 'gamma', null, 'pending', 2), word('f', 'delta', null, 'failed', 3),
        ]));
        localStorage.setItem('flashcards-local:cards', JSON.stringify(cards));
    }, LEGACY_CARDS);
}

module.exports = { seedLegacy, LEGACY_CARDS };

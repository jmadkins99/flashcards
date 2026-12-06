// Studying a Deck: swipes on the study Card and what it shows.

const { tap, waitFor } = require('./browser');

const STEP_MS = 8;
const cdpFor = new WeakMap();
let lastStamp = 0;

// A drag across the study stage, sent as raw mouse events that carry their own
// timestamps, so a flick's speed is exactly dx / steps / stepDelay whatever the
// load (see gym-tracker's tests/lib/deck.js). A flick is 8 ms a step; a slow
// drag passes stepDelay 40.
async function swipe(page, dx, dy, { steps = 6, stepDelay = STEP_MS } = {}) {
    if (!cdpFor.has(page)) cdpFor.set(page, await page.createCDPSession());
    const cdp = cdpFor.get(page);
    const from = await page.evaluate(() => {
        const r = document.querySelector('.study-stage').getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    let t = Math.max(Date.now(), lastStamp + 1);
    const send = (type, x, y, buttons, button = 'left') => {
        lastStamp = t;
        return cdp.send('Input.dispatchMouseEvent', {
            type, x, y, button, buttons, timestamp: t / 1000,
            ...(type === 'mouseMoved' ? {} : { clickCount: 1 }),
        });
    };
    await send('mouseMoved', from.x, from.y, 0, 'none');
    await send('mousePressed', from.x, from.y, 1);
    let at = from;
    for (let i = 1; i <= steps; i++) {
        t += stepDelay;
        at = { x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps };
        await send('mouseMoved', at.x, at.y, 1);
    }
    t += 1;
    await send('mouseReleased', at.x, at.y, 0);
}

const DIRECTIONS = { up: [0, -180], right: [180, 0], left: [-180, 0], down: [0, 180] };
const swipeDirection = (page, direction, options) => swipe(page, ...DIRECTIONS[direction], options);

// Opens the named Deck from its row on the Decks tab and waits for its Card.
async function openDeck(page, deckName) {
    const handle = await page.evaluateHandle((deckName) =>
        Array.from(document.querySelectorAll('.deck-row')).find((r) =>
            r.querySelector('.deck-name').textContent.trim() === deckName).querySelector('.deck-row-main'), deckName);
    await tap(page, handle);
    await waitFor(page, 'the Flashcards tab to show the Deck', () => !!document.querySelector('.study-stage'));
}

const goToTab = (page, label) => tap(page, '.bottom-nav-btn', { text: new RegExp(label) });

// What the study stage shows now.
const shown = (page) => page.evaluate(() => {
    const card = document.querySelector('.study-card:not(.leaving)');
    const text = (sel) => { const e = card.querySelector(sel); return e ? e.textContent.trim() : null; };
    return {
        id: card.dataset.cardId || null,
        side: text('.study-side-label'),
        text: text('.study-text'),
        done: card.classList.contains('study-done'),
        next: text('.study-next'),
        hints: Array.from(card.querySelectorAll('.grade-hint')).map((h) => h.dataset.grade + ':' + h.textContent.trim()),
        swipeUp: !!card.querySelector('.card-hint'),
    };
});

// Flips the Card with an upward swipe and waits for the hints.
async function flip(page) {
    await swipeDirection(page, 'up');
    await waitFor(page, 'the Grade hints', () => document.querySelectorAll('.grade-hint').length === 4);
}

// Waits for the stage to show a Card other than `id`.
const waitForOtherCard = (page, id) => waitFor(page, 'the next Card', (id) => {
    const card = document.querySelector('.study-card:not(.leaving)');
    return !!card && (card.dataset.cardId || 'done') !== id;
}, id || 'none');

const storedCards = (page) => page.evaluate(() => JSON.parse(storage.getItem('cards') || '[]'));

module.exports = { swipe, swipeDirection, openDeck, goToTab, shown, flip, waitForOtherCard, storedCards };

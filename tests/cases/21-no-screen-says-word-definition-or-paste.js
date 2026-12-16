// What this test covers
// ----------------------
// No screen says Word, Definition or Paste: the Decks tab, the New Deck and
// Add cards sheets, a studied Card on both sides, the edit sheet with its
// delete confirm, and Settings use Card, Front and Back.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, openAddCards, appErrors } = require('../lib/decks');
const { openDeck, flip } = require('../lib/study');
const { openSheet, sheetButton } = require('../lib/edit');
const { openSettings } = require('../lib/settings');

const BANNED = /\b(word|words|definition|definitions|paste)\b/i;

// Everything on screen: its text, placeholders, labels and titles.
const visible = (page) => page.evaluate(() => [document.body.innerText].concat(
    Array.from(document.querySelectorAll('[placeholder], [aria-label], [title]')).map((e) =>
        [e.getAttribute('placeholder'), e.getAttribute('aria-label'), e.getAttribute('title')].filter(Boolean).join(' '))).join('\n'));

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        const screens = [];
        const look = async (name) => screens.push([name, BANNED.exec(await visible(page))]);
        const close = async () => { await page.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((e) => e.remove())); };

        await tap(page, '.add-deck-btn');
        await waitFor(page, 'the Add deck sheet', () => !!document.querySelector('.modal-overlay input'));
        await look('the New Deck sheet');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Cancel' });
        await addDeck(page, 'Vocab', 'one\ntwo');
        await look('the Decks tab');
        await openAddCards(page, 'Vocab');
        await look('the Add cards sheet');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
        await openSettings(page);
        await look('Settings');
        await tap(page, '.modal .modal-btn', { text: 'Close' });

        await openDeck(page, 'Vocab');
        await look('the Front');
        await flip(page);
        await look('the Back');
        await openSheet(page);
        await look('the edit sheet');
        await sheetButton(page, 'Delete card');
        await look('the delete confirm');

        eq(screens.filter(([, hit]) => hit), [], 'no screen says Word, Definition or Paste');
        eq(screens.length, 8, 'every screen was looked at');
        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: no screen says Word, Definition or Paste.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

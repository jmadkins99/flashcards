// What this test covers
// ----------------------
// The shell with no Decks: the Decks tab holds only the Add deck button, the
// bottom nav switches to the Flashcards tab, which points back to the Decks
// tab because no Deck is open, and the Decks tab comes back from the nav.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');

const contentText = (page) => page.evaluate(() => document.querySelector('.content').innerText.trim());
const contentButtons = (page) => page.evaluate(() =>
    Array.from(document.querySelectorAll('.content button')).map((b) => b.textContent.trim()));
const activeTab = (page) => page.evaluate(() =>
    Array.from(document.querySelectorAll('.bottom-nav-btn.active')).map((b) => b.lastChild.textContent.trim()));

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        eq(await contentButtons(page), ['Add deck'], 'with no Decks the Decks tab holds only Add deck');
        eq(await contentText(page), 'Add deck', 'with no Decks the Decks tab shows nothing but Add deck');
        eq(await activeTab(page), ['Decks'], 'the app opens on the Decks tab');
        eq(await page.evaluate(() => Array.from(document.querySelectorAll('.bottom-nav-btn')).map((b) => b.lastChild.textContent.trim())),
            ['Decks', 'Flashcards'], 'the bottom nav has a Decks and a Flashcards tab');

        await tap(page, '.bottom-nav-btn', { text: /Flashcards/ });
        await waitFor(page, 'the Flashcards tab to show', () => !document.querySelector('.add-deck-btn'));
        eq(await activeTab(page), ['Flashcards'], 'the Flashcards tab is active after the tap');
        eq(await contentText(page).then((t) => t.includes('Open a deck from the Decks tab')), true,
            'with no Deck open the Flashcards tab points to the Decks tab');

        await tap(page, '.bottom-nav-btn', { text: /Decks/ });
        await waitFor(page, 'the Decks tab to come back', () => !!document.querySelector('.add-deck-btn'));
        eq(await contentButtons(page), ['Add deck'], 'the Decks tab is back with only Add deck');

        eq(errors, [], 'no console errors');
        console.log('PASS: empty shell shows Add deck only; the nav switches tabs.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

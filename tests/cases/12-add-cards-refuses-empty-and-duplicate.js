// What this test covers
// ----------------------
// Add cards refuses an empty Front or Back (after trimming) and a Front that
// matches an existing Card's Front in the Deck, ignoring case, each with a
// message, and adds nothing then. A Front used in another Deck is fine.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, addCards, openAddCards, typeCard, formError, storedWords, appErrors } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Other');
        await addCards(page, 'Other', [['Spain', 'Madrid']]);
        await addDeck(page, 'Capitals');
        await addCards(page, 'Capitals', [['France', 'Paris']]);
        await openAddCards(page, 'Capitals');
        const refused = async (front, back, pattern, why) => {
            const before = await formError(page);
            await typeCard(page, front, back);
            await waitFor(page, why, (before) => { const e = document.querySelector('.form-error'); return !!e && e.textContent.trim() !== before; }, before);
            eq(pattern.test(await formError(page)), true, why + ': ' + await formError(page));
            eq(await storedWords(page, 'Capitals'), ['France'], why + ' added nothing');
        };
        await refused('   ', 'Berlin', /front/i, 'an empty Front is refused');
        await refused('Germany', '  ', /back/i, 'an empty Back is refused');
        await refused('fRANCE', 'Lyon', /already in this deck/, 'a Front that matches one in the Deck, ignoring case, is refused');
        eq(await page.evaluate((s) => document.querySelector(s).value, 'textarea[aria-label="Front"]'), 'fRANCE', 'the refused text stays in the boxes');

        await typeCard(page, 'Spain', 'Madrid');
        await waitFor(page, 'a Front used in another Deck to be accepted', () => JSON.parse(storage.getItem('words')).length === 3);
        eq(await storedWords(page, 'Capitals'), ['France', 'Spain'], 'the same Front in another Deck is fine');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Add cards refuses empty sides and duplicate Fronts.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

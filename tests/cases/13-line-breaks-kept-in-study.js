// What this test covers
// ----------------------
// Line breaks typed in Front or Back are kept and shown in Study, on both
// the Forward and the Reverse side.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, addCards, appErrors } = require('../lib/decks');
const { openDeck, flip } = require('../lib/study');

const text = (page) => page.evaluate(() => {
    const el = document.querySelector('.study-card:not(.leaving) .study-text');
    return { inner: el.innerText, white: getComputedStyle(el).whiteSpace };
});

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Poems');
        await addCards(page, 'Poems', [['roses are red\nviolets are blue', 'sugar is sweet\nand so are you']]);
        await openDeck(page, 'Poems');
        const front = await text(page);
        eq(front.inner, 'roses are red\nviolets are blue', 'the Front shows its line break');
        await flip(page);
        eq((await text(page)).inner, 'sugar is sweet\nand so are you', 'the Back shows its line break');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: line breaks in Front and Back show in Study.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

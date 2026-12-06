// What this test covers
// ----------------------
// Every button on the Study screen is at least 59 CSS px each way, which a
// phone renders at 0.75 scale as the 44px tap target AGENTS.md asks for: the
// pencil, the Undo pill, the header gear and the bottom nav.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary } = require('../lib/dictionary');
const { addDeck, appErrors } = require('../lib/decks');
const { openDeck, flip, swipeDirection, waitForOtherCard, shown } = require('../lib/study');

const NOW = '2026-12-07T10:00:00-07:00';
const MIN = 59;

const sizes = (page) => page.evaluate(() => {
    const out = {};
    // Only buttons Josh can see and reach: shown, and wholly inside the viewport.
    const onScreen = (e, r) => getComputedStyle(e).visibility === 'visible' && r.width > 0 && r.height > 0
        && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    const add = (name, sel) => document.querySelectorAll(sel).forEach((e, i) => {
        const r = e.getBoundingClientRect();
        if (onScreen(e, r)) out[name + i] = [Math.round(r.width), Math.round(r.height)];
    });
    add('pencil', '.edit-pencil');
    add('undo', '.undo-pill');
    add('gear', '.settings-btn');
    add('nav', '.bottom-nav-btn');
    return out;
});

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        dictionary(page);
        await setNow(page, NOW);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await addDeck(page, 'Vocab', 'one\ntwo');
        await waitFor(page, 'every Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        await openDeck(page, 'Vocab');
        const before = (await shown(page)).id;
        await flip(page);
        await swipeDirection(page, 'right');
        await waitForOtherCard(page, before);

        const all = await sizes(page);
        eq(Object.keys(all).filter((k) => /^(pencil|undo|gear)/.test(k)).length, 3, 'pencil, Undo and gear are all on screen');
        eq(Object.keys(all).filter((k) => k.startsWith('nav')).length >= 2, true, 'the bottom nav buttons are on screen');
        const small = Object.entries(all).filter(([, [w, h]]) => w < MIN || h < MIN);
        eq(small, [], 'no Study-screen button is under ' + MIN + ' CSS px');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Study-screen buttons meet the tap-target size.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

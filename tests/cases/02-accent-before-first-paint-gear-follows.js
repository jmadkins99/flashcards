// What this test covers
// ----------------------
// The day's accent colour is on <html> before the app first renders (so no
// default-purple flash), is the palette for the day, and the gear is tinted
// with that palette's `hi` shade.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, setNow } = require('../lib/browser');
const { eq } = require('../lib/assert');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await setNow(page, '2026-12-06T12:00:00-07:00');
        // Remember the accent the moment #root first gets a child.
        await page.evaluateOnNewDocument(() => {
            new MutationObserver((_, obs) => {
                const root = document.getElementById('root');
                if (root && root.childNodes.length) {
                    window.__accentAtFirstRender = document.documentElement.style.getPropertyValue('--accent');
                    obs.disconnect();
                }
            }).observe(document, { childList: true, subtree: true });
        });
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        const seen = await page.evaluate(() => {
            const palette = window.accentColor.paletteFor(new Date());
            const rgb = (hex) => 'rgb(' + [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ') + ')';
            return {
                expected: palette.accent,
                atFirstRender: window.__accentAtFirstRender,
                now: document.documentElement.style.getPropertyValue('--accent'),
                gear: getComputedStyle(document.querySelector('.settings-btn')).color,
                gearExpected: rgb(palette.hi),
            };
        });
        eq(seen.atFirstRender, seen.expected, 'the day\'s accent was set before the app first rendered');
        eq(seen.now, seen.expected, 'the day\'s accent is still the one on <html>');
        eq(seen.gear, seen.gearExpected, 'the gear is tinted with the day\'s accent');

        eq(errors, [], 'no console errors');
        console.log('PASS: accent applied before first render; gear follows it.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

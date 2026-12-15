// What this test covers
// ----------------------
// The day's accent colour is on <html> before the app first renders (so no
// default-purple flash), is the palette for the day, and the gear is tinted
// with that palette's `hi` shade.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, setNow } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await setNow(page, '2026-12-06T12:00:00-07:00');
        // Sample the accent on every frame from the very first one, and on
        // every change to <html>'s style, so a flash before React mounts shows.
        await page.evaluateOnNewDocument(() => {
            const seen = window.__accentSeen = [];
            const sample = () => seen.push(document.documentElement ? document.documentElement.style.getPropertyValue('--accent') : 'no <html>');
            new MutationObserver(sample).observe(document, { attributes: true, attributeFilter: ['style'], subtree: true });
            const frame = () => { sample(); requestAnimationFrame(frame); };
            requestAnimationFrame(frame);
        });
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        // The day's palette (Plum for 2026-12-06), written out so the case does not
        // take its expectations from the code under test.
        const ACCENT = '#49254e';
        const GEAR = 'rgb(89, 53, 94)'; // Plum's `hi`, #59355e
        const seen = await page.evaluate(() => ({
            samples: window.__accentSeen,
            now: document.documentElement.style.getPropertyValue('--accent'),
            gear: getComputedStyle(document.querySelector('.settings-btn .settings-gear')).stroke,
        }));
        eq(seen.samples.length > 0, true, 'the accent was sampled');
        eq(Array.from(new Set(seen.samples)), [ACCENT], 'every sample, from the first frame on, was the accent of the day');
        eq(seen.now, ACCENT, 'the accent of the day is still the one on <html>');
        eq(seen.gear, GEAR, 'the gear itself is stroked with the hi shade of the day');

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

// Screenshot check script. Walks a list of screens and writes a PNG of each at
// phone (390x844, mobile, DPR 2) and desktop (1280x900) sizes.
//
// Usage (needs `npm install --no-package-lock` in tests/):
//
//   node tests/tools/screens.js <out-dir> <screens-module>
//   node tests/tools/screens.js /tmp/shots tests/tools/screens.example.js
//
// <screens-module> is a CommonJS file exporting the spec:
//
//   module.exports = {
//     seed: { 'someKey': 'value' },   // optional: raw items put in the
//                                     // `flashcards-local:` namespace
//     screens: [
//       { name: 'decks' },                                   // shoot as loaded
//       { name: 'flashcards', run: async (page, h) => { ... } }, // act, then shoot
//     ],
//   };
//
// Screens run in order on one page per size, so a step builds on the last
// (`h.reload()` inside `run` starts over). `h` is { pause, tap, reload }.
// Files are `NN-<name>-<size>.png`; each path is printed. Omit `seed` to
// start from an empty app.
//
// It serves the repo on its own free port with tests/lib/server.js and never
// touches real data: the page is always on 127.0.0.1, so localStorage is the
// `flashcards-local:` namespace, and the script refuses to run if it is not.
// The server and Chrome are stopped in a `finally`, even when a screen
// throws. It does not take the machine-wide test lock.

const fs = require('fs');
const path = require('path');
const TESTS = path.join(__dirname, '..');
const pkg = require(path.join(TESTS, 'package.json'));
const stale = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    .filter((n) => !fs.existsSync(path.join(TESTS, 'node_modules', n, 'package.json')));
if (stale.length) {
    console.error('Test dependencies are not installed (' + stale.join(', ') + '). Run: cd tests && npm install');
    process.exit(1);
}
const LIB = path.join(__dirname, '..', 'lib');
const { launch, waitForApp, tap } = require(path.join(LIB, 'browser'));
const { start } = require(path.join(LIB, 'server'));
const { APP_ROOT } = require(path.join(LIB, 'paths'));

const NS = 'flashcards-local:';
const SIZES = {
    phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true },
    desktop: { width: 1280, height: 900, deviceScaleFactor: 1 },
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function reload(page) {
    await page.reload({ waitUntil: 'networkidle0' });
    await waitForApp(page);
    await pause(400);
}

async function walk(browser, url, spec, size, outDir) {
    const page = await browser.newPage();
    try {
        await page.setViewport(SIZES[size]);
        await page.goto(url, { waitUntil: 'networkidle0' });
        if (new URL(page.url()).hostname !== '127.0.0.1') throw new Error('page is not on 127.0.0.1: ' + page.url());
        // Each size starts from the same saved data, so a screen that adds a
        // Deck works at both sizes.
        await page.evaluate((ns, items) => {
            for (const k of Object.keys(localStorage)) if (k.startsWith(ns)) localStorage.removeItem(k);
            for (const [k, v] of Object.entries(items)) localStorage.setItem(ns + k, v);
        }, NS, spec.seed || {});
        await reload(page);
        const h = { pause, reload: () => reload(page), tap: (sel, opts) => tap(page, sel, opts) };
        let n = 0;
        for (const screen of spec.screens) {
            if (screen.run) await screen.run(page, h);
            await pause(400);
            const file = path.join(outDir, `${String(++n).padStart(2, '0')}-${screen.name}-${size}.png`);
            await page.screenshot({ path: file });
            console.log('shot', file);
        }
    } finally {
        await page.close().catch(() => {});
    }
}

async function main() {
    const [outArg, modArg] = process.argv.slice(2);
    if (!modArg || !outArg) throw new Error('usage: node screens.js <out-dir> <screens-module>');
    const spec = require(path.resolve(modArg));
    if (!Array.isArray(spec.screens) || !spec.screens.length) throw new Error('screens module needs a non-empty `screens` array');
    const outDir = path.resolve(outArg);
    fs.mkdirSync(outDir, { recursive: true });

    let server, browser;
    try {
        server = await start({ root: APP_ROOT });
        browser = await launch();
        for (const size of Object.keys(SIZES)) {
            await walk(browser, server.url + '/index.html', spec, size, outDir);
        }
    } finally {
        if (browser) await browser.close().catch(() => {});
        if (server) await server.stop();
    }
}

main().catch((e) => { console.error(e); process.exit(1); });

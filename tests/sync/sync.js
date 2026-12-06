// Cloud sync against the Firebase emulators (run by cases/80, inside
// `firebase emulators:exec`). Two devices (two browser contexts, each with its
// own localStorage) sign in as the owner's Google account:
// - Decks made before signing in are uploaded on first sign-in, as one
//   schedule document plus Word chunks of about 500 Words;
// - the second device gets them, and a Grade on the first shows up on the
//   second without a reload, rewriting only the schedule document;
// - Sign out in Settings reloads the page and the Decks stay on the device;
// - the rules let only the owner's account in, and only to the documents the
//   app uses, and refuse a write whose base is not the cloud's current rev.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq, ok } = require('../lib/assert');
const { openSettings } = require('../lib/failed');
const { deckCounts } = require('../lib/decks');
const { openDeck, flip, swipeDirection, waitForOtherCard, shown } = require('../lib/study');

const OWNER_EMAIL = 'clowdmail@gmail.com';
const DECK = 'deck1';
const WORDS = 1001; // positions 0..1000: three chunks of up to 500

// The pre-sign-in state: one Deck of 1001 Words, three of them with Cards.
function seed() {
    if (localStorage.getItem('flashcards-local:decks')) return;
    const words = [];
    const cards = [];
    for (let p = 0; p < 1001; p++) {
        words.push({ id: 'w' + p, deckId: 'deck1', text: 'word' + p, definition: 'n. meaning ' + p, fetchStatus: 'done', position: p, modified: 1 });
        if (p < 3) {
            for (const ord of [0, 1]) {
                cards.push({ id: '10000000000000000' + p + ord, wordId: 'w' + p, ord, type: 0, queue: 0, due: p, interval: 0,
                    easeFactor: 0, reps: 0, lapses: 0, remainingSteps: 0, modified: 1 });
            }
        }
    }
    localStorage.setItem('flashcards-local:decks', JSON.stringify([{ id: 'deck1', name: 'Vocab', nextPosition: 1001 }]));
    localStorage.setItem('flashcards-local:words', JSON.stringify(words));
    localStorage.setItem('flashcards-local:cards', JSON.stringify(cards));
}
const optIn = () => localStorage.setItem('flashcards.firebaseDev', 'true');

const googleSignIn = (page, sub, email) => page.evaluate((sub, email) => firebase.auth().signInWithCredential(
    firebase.auth.GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true }))), sub, email);

const cloud = (page, path) => page.evaluate((path) => firebase.firestore()
    .doc('users/' + firebase.auth().currentUser.uid + '/' + path).get({ source: 'server' })
    .then((s) => (s.exists ? s.data() : null)), path);

const waitCloud = (page, label, path, test) => waitFor(page, label, (path, test) => firebase.firestore()
    .doc('users/' + firebase.auth().currentUser.uid + '/' + path).get({ source: 'server' })
    .then((s) => s.exists && new Function('d', 'return ' + test)(s.data())), path, test);

async function device(server, browser) {
    const page = await browser.newPage();
    const errors = attachConsole(page);
    await page.evaluateOnNewDocument(optIn);
    await page.goto(server.url + '/index.html', { waitUntil: 'load' });
    await waitForApp(page);
    return { page, errors };
}

(async () => {
    const server = await start({ root: APP_ROOT });
    const browserA = await launch();
    const browserB = await launch();
    const browserC = await launch();
    try {
        // A: a Deck made before signing in.
        const pageA = await browserA.newPage();
        const errorsA = attachConsole(pageA);
        await pageA.evaluateOnNewDocument(optIn);
        await pageA.evaluateOnNewDocument(seed);
        await pageA.goto(server.url + '/index.html', { waitUntil: 'load' });
        await waitForApp(pageA);

        // Signed out, the app runs on localStorage alone and Settings offers Sign in.
        eq(await pageA.evaluate(() => cloudSync.ready), 'signed-out', 'signed out');
        await openSettings(pageA);
        const buttons = () => pageA.evaluate(() => Array.from(document.querySelectorAll('.modal .modal-btn')).map((b) => b.textContent.trim()));
        await waitFor(pageA, 'Sign in', () => document.querySelectorAll('.modal .modal-btn').length === 2);
        eq(await buttons(), ['Sign in with Google', 'Close'], 'Settings offers Sign in with Google');
        eq(await deckCounts(pageA, 'Vocab'), 'New 3 · Learning 0 · Due 0', 'the local Deck is there');

        // Signing in reloads the page (the popup's own step can't run headless:
        // the credential is the emulator's fake Google account).
        await googleSignIn(pageA, 'owner-sub', OWNER_EMAIL);
        await pageA.reload({ waitUntil: 'load' });
        await waitForApp(pageA);
        eq(await pageA.evaluate(() => cloudSync.ready), 'signed-in', 'signed in after the reload');
        await openSettings(pageA);
        await waitFor(pageA, 'Sign out', () => document.querySelectorAll('.modal .modal-btn').length === 2);
        eq(await buttons(), ['Sign out', 'Close'], 'Settings offers Sign out');
        await tap(pageA, '.modal .modal-btn', { text: 'Close' });

        // First sign-in: the Deck goes up as a schedule document and three Word chunks.
        await waitCloud(pageA, 'the schedule document', 'decks/' + DECK, 'true');
        const schedule = await cloud(pageA, 'decks/' + DECK);
        eq([schedule.name, schedule.nextPosition, Object.keys(schedule.cards).length, 'words' in schedule], ['Vocab', WORDS, 6, false],
            'the schedule document holds the Deck and its Cards, no Words');
        const chunkSizes = [];
        for (let n = 0; n < 3; n++) {
            await waitCloud(pageA, 'chunk ' + n, 'chunks/' + DECK + '-' + n, 'true');
            chunkSizes.push((await cloud(pageA, 'chunks/' + DECK + '-' + n)).words.length);
        }
        eq(chunkSizes, [500, 500, 1], 'Words go up in chunks of about 500');
        const chunkRevs = [];
        for (let n = 0; n < 3; n++) chunkRevs.push((await cloud(pageA, 'chunks/' + DECK + '-' + n)).rev);

        // B: the same account on a second device, with nothing local.
        const { page: pageB, errors: errorsB } = await device(server, browserB);
        eq(await pageB.evaluate(() => cloudSync.ready), 'signed-out', 'B is signed out');
        await googleSignIn(pageB, 'owner-sub', OWNER_EMAIL);
        await pageB.reload({ waitUntil: 'load' });
        await waitForApp(pageB);
        await waitFor(pageB, "A's Deck with its Words", () => document.querySelectorAll('.deck-row').length === 1
            && JSON.parse(storage.getItem('words')).length === 1001);
        eq(await deckCounts(pageB, 'Vocab'), 'New 3 · Learning 0 · Due 0', 'B has the Deck, with its Cards');
        eq(await pageB.evaluate(() => JSON.parse(storage.getItem('words')).length), WORDS, 'and every Word, mirrored in localStorage');

        // A Grade on A reaches B without a reload, and rewrites only the schedule document.
        await openDeck(pageA, 'Vocab');
        const before = await shown(pageA);
        await flip(pageA);
        await swipeDirection(pageA, 'right'); // Good
        await waitForOtherCard(pageA, before.id);
        await waitFor(pageB, 'the Grade on B', () => document.querySelector('.deck-counts').textContent.includes('Learning 1'));
        eq(await deckCounts(pageB, 'Vocab'), 'New 2 · Learning 1 · Due 0', "A's Grade shows on B without a reload");
        const after = await cloud(pageA, 'decks/' + DECK);
        ok(after.rev !== schedule.rev, 'the Grade rewrote the schedule document');
        const revsAfter = [];
        for (let n = 0; n < 3; n++) revsAfter.push((await cloud(pageA, 'chunks/' + DECK + '-' + n)).rev);
        eq(revsAfter, chunkRevs, 'and no Word chunk');

        // Sign out: the page reloads, the Deck stays, Sign in is offered again.
        await pageB.evaluate(() => { window.__before = 1; });
        await openSettings(pageB);
        await tap(pageB, '.modal .modal-btn', { text: 'Sign out' });
        await waitFor(pageB, 'the reload', () => window.__before === undefined);
        await waitForApp(pageB);
        eq(await pageB.evaluate(() => cloudSync.ready), 'signed-out', 'signed out after Sign out');
        eq(await deckCounts(pageB, 'Vocab'), 'New 2 · Learning 1 · Due 0', 'the Deck stays on the device');

        // The rules: only the owner's account, only the documents the app uses,
        // and only a write based on the cloud's current rev.
        const owner = await pageA.evaluate(() => firebase.auth().currentUser.uid);
        const own = (path) => 'users/' + owner + '/' + path;
        const set = (path, data) => pageA.evaluate((path, data) => firebase.firestore().doc(path).set(data)
            .then(() => 'allowed', (e) => e.code), path, data);
        eq(await set(own('decks/' + DECK), { name: 'x', rev: 'r1', base: 'not-the-current-rev' }), 'permission-denied', 'a write on a stale base is refused');
        eq(await set(own('decks/' + DECK), { name: 'x', rev: 'r1' }), 'permission-denied', 'a write with no base is refused');
        eq(await set(own('decks/' + DECK), { name: 'Vocab', rev: 'r1', base: after.rev }), 'allowed', 'a write on the current rev goes through');
        eq(await set(own('other/x'), { x: 1 }), 'permission-denied', 'a document the app does not use is refused');
        eq(await set('users/someone-else/decks/d', { rev: 'r' }), 'permission-denied', "another user's documents are refused");

        const pageC = await browserC.newPage();
        await pageC.evaluateOnNewDocument(optIn);
        await pageC.goto(server.url + '/index.html', { waitUntil: 'load' });
        await waitForApp(pageC);
        await pageC.evaluate(() => cloudSync.ready);
        await googleSignIn(pageC, 'stranger-sub', 'stranger@example.com');
        const stranger = await pageC.evaluate(() => firebase.auth().currentUser.uid);
        eq(await pageC.evaluate((p) => firebase.firestore().doc(p).get({ source: 'server' }).then(() => 'allowed', (e) => e.code),
            'users/' + stranger + '/decks/' + DECK), 'permission-denied', "another Google account can't use even its own path");
        eq(await pageC.evaluate((p) => firebase.firestore().doc(p).get({ source: 'server' }).then(() => 'allowed', (e) => e.code),
            own('decks/' + DECK)), 'permission-denied', "or read the owner's Deck");

        eq(errorsA.concat(errorsB).filter((e) => !/Failed to load resource|\[sync\] write refused/.test(e)), [], 'no console errors');
        console.log('PASS: sign-in and live sync on the emulators.');
    } finally {
        await browserA.close();
        await browserB.close();
        await browserC.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

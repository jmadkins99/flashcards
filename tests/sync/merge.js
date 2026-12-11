// Merging and deletions that stick, on the Firebase emulators (run by
// cases/90, on ports of their own). Two devices (A and B, two browser
// contexts) sign in as the owner's Google account; a device goes offline with
// Firestore's disableNetwork and comes back with enableNetwork:
// - Words still waiting on a Definition, or Failed, that arrive from the
//   cloud (an old device pushed them) are dropped, and their tombstones reach
//   the cloud and the other device;
// - both Grade different Cards while offline: neither Grade is lost, and the
//   Study day counts both;
// - both Grade the same Card, and each has a Card the other doesn't: the newer
//   Card wins, Card by Card;
// - an offline device that edits and Grades a Word another device deleted
//   does not bring it back, and its edit to another Word stays;
// - an offline device that edits a Deck another device deleted does not bring
//   it back, and the rules refuse creating a deleted Deck's documents.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');

const OWNER_EMAIL = 'clowdmail@gmail.com';
const DECK = 'deck1';
const T = Date.now() + 3600 * 1000; // grading times, ahead of the clock

// Cards w0..w2, each with its two Directions.
function seed() {
    if (localStorage.getItem('flashcards-local:decks')) return;
    const words = [];
    const cards = [];
    for (let p = 0; p < 3; p++) {
        words.push({ id: 'w' + p, deckId: 'deck1', text: 'word' + p, definition: 'n. meaning ' + p, position: p, modified: 1 });
        for (const ord of [0, 1]) {
            cards.push({ id: '10000000000000000' + p + ord, wordId: 'w' + p, ord, type: 0, queue: 0, due: p, interval: 0,
                easeFactor: 0, reps: 0, lapses: 0, remainingSteps: 0, modified: 1 });
        }
    }
    localStorage.setItem('flashcards-local:decks', JSON.stringify([{ id: 'deck1', name: 'Vocab', nextPosition: 3 }]));
    localStorage.setItem('flashcards-local:words', JSON.stringify(words));
    localStorage.setItem('flashcards-local:cards', JSON.stringify(cards));
}
const optIn = () => {
    localStorage.setItem('flashcards.firebaseDev', 'true');
    localStorage.setItem('flashcards.emulatorPorts', JSON.stringify({ auth: 9299, firestore: 8280 }));
};

const googleSignIn = (page, sub, email) => page.evaluate((sub, email) => firebase.auth().signInWithCredential(
    firebase.auth.GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true }))), sub, email);

const waitCloud = (page, label, path, test) => waitFor(page, label, (path, test) => firebase.firestore()
    .doc('users/' + firebase.auth().currentUser.uid + '/' + path).get({ source: 'server' })
    .then((s) => new Function('d', 'return ' + test)(s.exists ? s.data() : null)), path, test);

const cloud = (page, path) => page.evaluate((path) => firebase.firestore()
    .doc('users/' + firebase.auth().currentUser.uid + '/' + path).get({ source: 'server' })
    .then((s) => (s.exists ? s.data() : null)), path);

const network = (page, on) => page.evaluate((on) => (on ? firebase.firestore().enableNetwork() : firebase.firestore().disableNetwork()), on);
// Firestore's local copy of a document, which an offline write reaches at once.
const waitCached = (page, label, path, test) => waitFor(page, label, (path, test) => firebase.firestore()
    .doc('users/' + firebase.auth().currentUser.uid + '/' + path).get({ source: 'cache' })
    .then((s) => s.exists && new Function('d', 'return ' + test)(s.data())), path, test);
// Online: every write this device has made so far has reached the server.
const drained = (page) => page.evaluate(() => firebase.firestore().waitForPendingWrites());
const SCHEDULE = 'schedules/' + DECK + '-0'; // the schedule chunk holding every Card here
const cardsOf = 'd && JSON.parse(d.cards)'; // a waitCloud test's view of its Cards
const cloudCards = async (page) => JSON.parse((await cloud(page, SCHEDULE)).cards);
const stored = (page, key) => page.evaluate((key) => JSON.parse(storage.getItem(key)), key);
const card = (cards, id) => cards.find((c) => c.id === id);

const A0 = '10000000000000000'; // card ids: A0 + word number + side
const cid = (p, ord) => A0 + p + ord;

(async () => {
    const server = await start({ root: APP_ROOT });
    const browsers = [await launch(), await launch()];
    const errors = [];
    try {
        const open = async (browser, seeded) => {
            const page = await browser.newPage();
            errors.push(attachConsole(page));
            await page.evaluateOnNewDocument(optIn);
            if (seeded) await page.evaluateOnNewDocument(seed);
            await page.goto(server.url + '/index.html', { waitUntil: 'load' });
            await waitForApp(page);
            await googleSignIn(page, 'owner-sub', OWNER_EMAIL);
            await page.reload({ waitUntil: 'load' });
            await waitForApp(page);
            await page.evaluate(() => cloudSync.ready);
            return page;
        };
        const A = await open(browsers[0], true);
        await waitCloud(A, 'the Cards in the cloud', 'chunks/' + DECK + '-0', 'd && d.words.length === 3');
        await waitCloud(A, 'the Directions in the cloud', SCHEDULE, cardsOf + ' && Object.keys(' + cardsOf + ').length === 6');
        await waitCloud(A, 'the Deck in the cloud', 'decks/' + DECK, 'true');
        const B = await open(browsers[1], false);
        await waitFor(B, "A's Cards and Directions", () => JSON.parse(storage.getItem('words') || '[]').length === 3
            && JSON.parse(storage.getItem('cards') || '[]').length === 6);

        // An old device pushes a Word still waiting on its Definition and a Failed
        // word: both devices drop them, and their tombstones reach the cloud.
        await A.evaluate(async (path, deck) => {
            const ref = firebase.firestore().doc('users/' + firebase.auth().currentUser.uid + '/' + path);
            const d = (await ref.get({ source: 'server' })).data();
            const old = (id, status, position) => ({ id, deckId: deck, text: 'old-' + id, definition: null, fetchStatus: status, position, modified: 1 });
            await ref.set({ ...d, words: [...d.words, old('p0', 'pending', 3), old('p1', 'failed', 4)], rev: 'by-hand-' + Math.random(), base: d.rev });
        }, 'chunks/' + DECK + '-0', DECK);
        await waitCloud(A, 'the waiting Word tombstone', 'tombstones/p0', 'd && d.kind === "word"');
        await waitCloud(A, 'the Failed word tombstone', 'tombstones/p1', 'd && d.kind === "word"');
        await waitCloud(A, 'the chunk without them', 'chunks/' + DECK + '-0', 'd.words.length === 3 && !d.words.some((w) => w.id === "p0" || w.id === "p1")');
        for (const page of [A, B]) {
            await waitFor(page, 'the old Words to be dropped with tombstones', () => {
                const ids = JSON.parse(storage.getItem('tombstones')).map((t) => t.id);
                return ids.includes('p0') && ids.includes('p1') && JSON.parse(storage.getItem('words')).length === 3;
            });
            eq((await stored(page, 'words')).map((w) => w.id).sort(), ['w0', 'w1', 'w2'], 'only the finished Cards stay on both devices');
        }

        // Study both ways travels with the Deck, and a Deck document without the
        // field counts as on.
        await A.evaluate(() => Store.addDeck('Facts', false));
        const factsId = await A.evaluate(() => Store.getState().decks.find((d) => d.name === 'Facts').id);
        await waitCloud(A, 'the Facts Deck with the setting', 'decks/' + factsId, 'd && d.bothWays === false');
        await waitFor(B, 'the Facts Deck with the setting on B', (id) => {
            const deck = JSON.parse(storage.getItem('decks')).find((d) => d.id === id);
            return !!deck && deck.bothWays === false;
        }, factsId);
        eq(await B.evaluate((id) => Store.studiesBothWays(id), factsId), false, 'the setting reaches the other device');
        await A.evaluate(async (deckId) => {
            const uid = firebase.auth().currentUser.uid;
            await firebase.firestore().doc('users/' + uid + '/decks/' + deckId).set({ name: 'Bare', nextPosition: 0, history: null, rev: 'bare-1' });
        }, 'bare');
        await waitFor(B, 'the Deck document without the field', () => JSON.parse(storage.getItem('decks')).some((d) => d.id === 'bare'));
        eq(await B.evaluate(() => Store.studiesBothWays('bare')), true, 'a Deck document without the field counts as on');

        // Both Grade different Cards while offline.
        await network(A, false);
        await network(B, false);
        await A.evaluate((id, t) => Store.grade('deck1', id, 3, t), cid(0, 0), T);
        await B.evaluate((id, t) => Store.grade('deck1', id, 3, t), cid(2, 0), T + 1000);
        await waitCached(A, "A's Grade written", SCHEDULE, cardsOf + '["' + cid(0, 0) + '"].reps === 1');
        await waitCached(B, "B's Grade written", SCHEDULE, cardsOf + '["' + cid(2, 0) + '"].reps === 1');
        await network(A, true);
        await waitCloud(A, "A's Grade", SCHEDULE, cardsOf + '["' + cid(0, 0) + '"].reps === 1');
        await network(B, true);
        await waitCloud(B, "B's Grade too", SCHEDULE, cardsOf + '["' + cid(0, 0) + '"].reps === 1 && ' + cardsOf + '["' + cid(2, 0) + '"].reps === 1');
        for (const page of [A, B]) {
            await waitFor(page, 'both Grades', (a, b) => {
                const cards = JSON.parse(storage.getItem('cards'));
                return cards.find((c) => c.id === a).reps === 1 && cards.find((c) => c.id === b).reps === 1
                    && JSON.parse(storage.getItem('histories')).deck1.newStudied === 2;
            }, cid(0, 0), cid(2, 0));
            eq((await stored(page, 'histories')).deck1.newStudied, 2, 'the Study day counts both Grades');
        }

        // Both Grade the same Card (B later), and each has another Card the other lacks.
        await network(A, false);
        await network(B, false);
        await A.evaluate((a, b, t) => { Store.grade('deck1', a, 3, t); Store.grade('deck1', b, 3, t + 2000); }, cid(0, 0), cid(1, 0), T + 10000);
        await B.evaluate((a, t) => Store.grade('deck1', a, 1, t), cid(0, 0), T + 20000);
        await waitCached(A, "A's Grades written", SCHEDULE, cardsOf + '["' + cid(1, 0) + '"].reps === 1');
        await waitCached(B, "B's Grade written", SCHEDULE, cardsOf + '["' + cid(0, 0) + '"].modified === ' + (T + 20000));
        await network(B, true);
        await waitCloud(B, "B's newer Card", SCHEDULE, cardsOf + '["' + cid(0, 0) + '"].modified === ' + (T + 20000));
        await network(A, true);
        await waitCloud(A, "A's Card", SCHEDULE, cardsOf + '["' + cid(1, 0) + '"].reps === 1');
        const expect = { c00: T + 20000, c10: T + 12000, c20: T + 1000 };
        for (const page of [A, B]) {
            await waitFor(page, 'the merge', (a, ta, b, tb) => {
                const cards = JSON.parse(storage.getItem('cards'));
                return cards.find((c) => c.id === a).modified === ta && cards.find((c) => c.id === b).modified === tb;
            }, cid(0, 0), expect.c00, cid(1, 0), expect.c10);
            const cards = await stored(page, 'cards');
            eq([card(cards, cid(0, 0)).modified, card(cards, cid(1, 0)).modified, card(cards, cid(2, 0)).modified],
                [expect.c00, expect.c10, expect.c20], 'the newer of each Card wins, on both devices');
        }
        const merged = await cloudCards(A);
        eq([merged[cid(0, 0)].modified, merged[cid(1, 0)].modified, merged[cid(2, 0)].modified], [expect.c00, expect.c10, expect.c20], 'and in the cloud');

        // B is offline, edits w2 and Grades and edits w1, which A deletes meanwhile.
        await network(B, false);
        await B.evaluate((a) => {
            Store.editCard('w1', 'word1 edited', 'n. edited');
            Store.editCard('w2', 'word2 edited', 'n. edited 2');
            Store.grade('deck1', a, 3, Date.now() + 7200000);
        }, cid(1, 1));
        await waitCached(B, "B's edits written", 'chunks/' + DECK + '-0', 'd.words.some((w) => w.id === "w2" && w.text === "word2 edited")');
        await waitCached(B, "B's Grade written", SCHEDULE, cardsOf + '["' + cid(1, 1) + '"].reps === 1');
        await A.evaluate(() => Store.deleteCard('w1'));
        await waitCloud(A, 'the Word tombstone', 'tombstones/w1', 'd && d.kind === "word"');
        await waitCloud(A, 'the Word gone', 'chunks/' + DECK + '-0', '!d.words.some((w) => w.id === "w1")');
        await network(B, true);
        await waitCloud(B, "B's edit of w2", 'chunks/' + DECK + '-0', 'd.words.some((w) => w.id === "w2" && w.text === "word2 edited")');
        await drained(B);
        for (const page of [A, B]) {
            await waitFor(page, "the edit and the deletion", () => JSON.parse(storage.getItem('words')).some((w) => w.text === 'word2 edited'));
            const words = await stored(page, 'words');
            eq([words.some((w) => w.id === 'w1'), (await stored(page, 'cards')).some((c) => c.wordId === 'w1')], [false, false], 'the deleted Word stays deleted on both devices');
        }
        eq([(await cloud(A, 'chunks/' + DECK + '-0')).words.some((w) => w.id === 'w1'),
            Object.values(await cloudCards(A)).some((c) => c.wordId === 'w1')], [false, false], 'and in the cloud');

        // B is offline, edits the Deck, which A deletes meanwhile.
        await network(B, false);
        await B.evaluate(() => { Store.renameDeck('deck1', 'Renamed'); Store.editCard('w0', 'word0 edited', 'n. edited 0'); });
        await waitCached(B, "B's edits written", 'decks/' + DECK, 'd.name === "Renamed"');
        await A.evaluate(() => Store.deleteDeck('deck1'));
        await waitCloud(A, 'the Deck tombstone', 'tombstones/' + DECK, 'd && d.kind === "deck"');
        await waitCloud(A, 'the Deck gone', 'decks/' + DECK, 'd === null');
        await network(B, true);
        await waitFor(B, 'the Deck to go', () => !JSON.parse(storage.getItem('decks')).some((d) => d.id === 'deck1'));
        await drained(B);
        await drained(A);
        eq([await cloud(A, 'decks/' + DECK), await cloud(A, 'chunks/' + DECK + '-0'), await cloud(A, SCHEDULE)], [null, null, null], "the cloud has none of the Deck's documents");
        eq([(await stored(A, 'decks')).filter((d) => d.id === 'deck1').length, (await stored(A, 'words')).length, (await stored(B, 'words')).length], [0, 0, 0], 'neither device has the Deck back');

        // The rules refuse creating a deleted Deck's documents.
        const owner = await A.evaluate(() => firebase.auth().currentUser.uid);
        const set = (path, data) => A.evaluate((path, data) => firebase.firestore().doc(path).set(data)
            .then(() => 'allowed', (e) => e.code), path, data);
        eq(await set('users/' + owner + '/decks/' + DECK, { name: 'x', rev: 'r1' }), 'permission-denied', 'the deleted Deck cannot be created again');
        eq(await set('users/' + owner + '/chunks/' + DECK + '-0', { deckId: DECK, chunk: 0, words: [], rev: 'r1' }), 'permission-denied', 'nor its chunks');
        eq(await set('users/' + owner + '/decks/other', { name: 'x', rev: 'r1' }), 'allowed', 'another Deck can');

        // A device that still holds a Word waiting on its Definition must not
        // let the migration's tombstone beat the finished copy another device
        // already synced.
        await A.evaluate(async (deck) => {
            const base = firebase.firestore().doc('users/' + firebase.auth().currentUser.uid);
            await base.collection('decks').doc(deck).set({ name: 'Late', nextPosition: 1, rev: 'late-d' });
            await base.collection('chunks').doc(deck + '-0').set({ deckId: deck, chunk: 0, rev: 'late-c',
                words: [{ id: 'q0', deckId: deck, text: 'late', definition: 'n. finished elsewhere', position: 0, modified: 5000 }] });
        }, 'deck2');
        const stale = await launch();
        browsers.push(stale);
        const C = await stale.newPage();
        errors.push(attachConsole(C));
        await C.evaluateOnNewDocument(optIn);
        await C.evaluateOnNewDocument(() => {
            localStorage.setItem('flashcards-local:decks', JSON.stringify([{ id: 'deck2', name: 'Late', nextPosition: 1 }]));
            localStorage.setItem('flashcards-local:words', JSON.stringify([
                { id: 'q0', deckId: 'deck2', text: 'late', definition: null, fetchStatus: 'pending', position: 0, modified: 1000 }]));
        });
        await C.goto(server.url + '/index.html', { waitUntil: 'load' });
        await waitForApp(C);
        await googleSignIn(C, 'owner-sub', OWNER_EMAIL);
        await C.reload({ waitUntil: 'load' });
        await waitForApp(C);
        await C.evaluate(() => cloudSync.ready);
        await waitFor(C, 'the finished copy', () => JSON.parse(storage.getItem('words')).some((w) => w.id === 'q0' && w.definition));
        await drained(C);
        eq([(await stored(C, 'tombstones')).some((t) => t.id === 'q0'), await cloud(A, 'tombstones/q0')], [false, null], 'the stale Word leaves no tombstone over the finished copy');

        const bad = errors.flat().filter((e) => !/Failed to load resource|\[sync\] (write refused|tombstone)/.test(e));
        eq(bad, [], 'no console errors');
        console.log('PASS: merging and tombstones on the emulators.');
    } finally {
        for (const b of browsers) await b.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

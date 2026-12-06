// What this test covers
// ----------------------
// A 200 gives the Word a Definition made of the first sense of each part of
// speech, up to three, each labelled, and the Word gets exactly two Cards that
// share its position: a Word card and a Definition card.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, deckCounts, storedWordRecords, appErrors } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const fake = dictionary(page);
        const open = async (waitUntil = 'networkidle0') => {
            await page.goto(server.url + '/index.html', { waitUntil });
            await waitForApp(page);
        };
        const statuses = async () => (await storedWordRecords(page)).words
            .sort((a, b) => a.position - b.position).map((w) => w.text + ':' + w.fetchStatus);

        fake.respond = (word) => found(word, [
            { partOfSpeech: 'adjective', definitions: [{ definition: 'long-winded' }, { definition: 'second adj sense' }] },
            { partOfSpeech: 'noun', definitions: [{ definition: 'a wordy person' }] },
            { partOfSpeech: 'adjective', definitions: [{ definition: 'duplicate part of speech' }] },
            { partOfSpeech: 'verb', definitions: [{ definition: 'to ramble' }] },
            { partOfSpeech: 'adverb', definitions: [{ definition: 'fourth part of speech' }] },
        ]);
        await open();
        await addDeck(page, 'Vocab', 'prolix');
        await waitFor(page, 'the Word to get its Definition', () =>
            JSON.parse(storage.getItem('words'))[0].fetchStatus === 'done');
        const { words, cards } = await storedWordRecords(page);
        eq(words[0].definition, 'adj. long-winded\nn. a wordy person\nv. to ramble', 'first sense of each part of speech, three at most, labelled');
        eq(cards.map((c) => c.side).sort(), ['definition', 'word'], 'exactly a Word card and a Definition card');
        eq(cards.map((c) => c.due), [words[0].position, words[0].position], 'both Cards share the Word position');
        eq(cards.map((c) => [c.type, c.queue, c.interval, c.reps]), [[0, 0, 0, 0], [0, 0, 0, 0]], 'both start as new Cards');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a 200 gives a labelled Definition and two Cards.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});

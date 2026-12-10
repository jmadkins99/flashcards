        // Owns the Decks and Words, mirrored in localStorage. A Deck is
        // { id, name, nextPosition, modified (only once renamed) }; a Word is { id, deckId, text, definition,
        // fetchStatus, position, modified }: a Word waits on its Definition
        // (definition null, fetchStatus 'pending') until one is fetched, and is
        // a Failed word (fetchStatus 'failed') when the dictionary doesn't know
        // it. A Word with a Definition has exactly two Cards, starting as Anki's
        // new Card as the Scheduler stores it: { id (a digit string, which seeds
        // fuzz), wordId, ord (0 Word card, 1 Definition card), type, queue, due,
        // interval, easeFactor, reps, lapses, remainingSteps, modified }, both
        // with due = the Word's position. Each Deck also keeps the Study day's
        // history { day, newStudied, reviewStudied } and the Store remembers
        // which Deck the Flashcards tab has open. Deleting a Deck or a Word leaves a tombstone
        // { id, kind: 'deck' | 'word', deleted } so that sync can make the
        // deletion stick.
        const Store = (() => {
            const listeners = new Set();
            const read = (key) => JSON.parse(storage.getItem(key) || '[]');
            let state = {
                decks: read('decks'), words: read('words'), cards: read('cards'), tombstones: read('tombstones'),
                histories: JSON.parse(storage.getItem('histories') || '{}'),
                openDeckId: JSON.parse(storage.getItem('openDeck') || 'null'),
            };
            // What Undo writes back for the last Grade: { deckId, cards, history }.
            // Kept in memory only.
            let lastUndo = null;

            const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

            // Each Deck's study queue as built, consumed by Grades and dropped by any other change.
            let queues = {};

            function commit(next) {
                state = next;
                queues = {};
                storage.setItem('decks', JSON.stringify(state.decks));
                storage.setItem('words', JSON.stringify(state.words));
                storage.setItem('cards', JSON.stringify(state.cards));
                storage.setItem('tombstones', JSON.stringify(state.tombstones));
                storage.setItem('histories', JSON.stringify(state.histories));
                storage.setItem('openDeck', JSON.stringify(state.openDeckId));
                listeners.forEach((listener) => listener());
            }

            // Makes a Deck from a name and a Paste. Returns { error } and changes
            // nothing, or { added, skipped }.
            function addDeck(name, pasteText) {
                name = name.trim();
                if (!name) return { error: 'Enter a deck name.' };
                if (state.decks.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
                    return { error: `A deck named "${name}" already exists.` };
                }
                const parsed = parsePaste(pasteText);
                if (parsed.error) return { error: parsed.error };

                const deck = { id: newId(), name, nextPosition: 0 };
                const now = Date.now();
                const words = parsed.words.map((text) => ({
                    id: newId(), deckId: deck.id, text, definition: null,
                    fetchStatus: 'pending', position: deck.nextPosition++, modified: now,
                }));
                commit({ ...state, decks: [...state.decks, deck], words: [...state.words, ...words] });
                return { added: words.length, skipped: parsed.skipped };
            }

            // Adds a Paste's Words to a Deck, after its existing Words. Returns
            // { error } and changes nothing, or { added, skipped }.
            function addWords(deckId, pasteText) {
                const deck = state.decks.find((d) => d.id === deckId);
                const existing = state.words.filter((w) => w.deckId === deckId).map((w) => w.text);
                const parsed = parsePaste(pasteText, existing);
                if (parsed.error) return { error: parsed.error };

                let nextPosition = deck.nextPosition;
                const now = Date.now();
                const words = parsed.words.map((text) => ({
                    id: newId(), deckId, text, definition: null,
                    fetchStatus: 'pending', position: nextPosition++, modified: now,
                }));
                commit({
                    ...state,
                    decks: state.decks.map((d) => d.id === deckId ? { ...d, nextPosition } : d),
                    words: [...state.words, ...words],
                });
                return { added: words.length, skipped: parsed.skipped };
            }

            // Renames a Deck. Returns { error } and changes nothing, or {}.
            function renameDeck(deckId, name) {
                name = name.trim();
                if (!name) return { error: 'Enter a deck name.' };
                if (state.decks.some((d) => d.id !== deckId && d.name.toLowerCase() === name.toLowerCase())) {
                    return { error: `A deck named "${name}" already exists.` };
                }
                commit({ ...state, decks: state.decks.map((d) => d.id === deckId ? { ...d, name, modified: Date.now() } : d) });
                return {};
            }

            // Removes a Deck with its Words and Cards, leaving a tombstone for
            // the Deck and for each Word.
            function deleteDeck(deckId) {
                const gone = new Set(state.words.filter((w) => w.deckId === deckId).map((w) => w.id));
                const deleted = Date.now();
                const tombstones = [
                    ...state.tombstones,
                    { id: deckId, kind: 'deck', deleted },
                    ...[...gone].map((id) => ({ id, kind: 'word', deleted })),
                ];
                const { [deckId]: removed, ...histories } = state.histories;
                commit({
                    histories,
                    openDeckId: state.openDeckId === deckId ? null : state.openDeckId,
                    decks: state.decks.filter((d) => d.id !== deckId),
                    words: state.words.filter((w) => w.deckId !== deckId),
                    cards: state.cards.filter((c) => !gone.has(c.wordId)),
                    tombstones,
                });
            }

            // A digit string, since Anki's fuzz seed is the Card's integer id. It is
            // made from the Word's id and the side, so two devices that fetch the
            // same Definition make the same Cards and sync merges them into one.
            function newCardId(wordId, ord) {
                let a = 0x811c9dc5;
                let b = 0x2545f491;
                for (const ch of wordId + ':' + ord) {
                    a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
                    b = Math.imul(b ^ ch.charCodeAt(0), 0x5bd1e995);
                    b ^= b >>> 13;
                }
                return String((BigInt(a & 0x7fffffff) << 32n) | BigInt(b >>> 0));
            }
            const newCard = (word, ord) => ({
                ...Scheduler.newCard(newCardId(word.id, ord), word.position), wordId: word.id, ord, modified: Date.now(),
            });

            const isPending = (word) => !!word && word.fetchStatus === 'pending';

            // The Words still waiting on their Definition, in Deck order and then
            // position order.
            function pendingWords() {
                const deckIndex = new Map(state.decks.map((d, i) => [d.id, i]));
                return state.words.filter(isPending).sort((a, b) =>
                    deckIndex.get(a.deckId) - deckIndex.get(b.deckId) || a.position - b.position);
            }

            const isFailed = (word) => !!word && word.fetchStatus === 'failed';

            // Gives a waiting or Failed word its Definition and the Cards it lacks,
            // at the Word's position. Cards that synced in before the Definition
            // are kept as they are, with their schedules.
            function giveDefinition(wordId, definition, allowed) {
                if (!allowed(state.words.find((w) => w.id === wordId))) return;
                const now = Date.now();
                const words = state.words.map((w) => w.id !== wordId ? w :
                    { ...w, definition, fetchStatus: 'done', modified: now });
                const word = words.find((w) => w.id === wordId);
                const missing = [0, 1].filter((ord) => !state.cards.some((c) => c.wordId === wordId && c.ord === ord));
                commit({ ...state, words, cards: [...state.cards, ...missing.map((ord) => newCard(word, ord))] });
            }

            const setDefinition = (wordId, definition) => giveDefinition(wordId, definition, isPending);

            // Gives a Failed word a hand-typed Definition. Returns { error } and
            // changes nothing when the text is blank.
            function setHandDefinition(wordId, definition) {
                definition = definition.trim();
                if (!definition) return { error: 'Enter a definition.' };
                giveDefinition(wordId, definition, isFailed);
                return {};
            }

            // Makes a waiting Word a Failed word, with no Cards.
            function setFailed(wordId) {
                if (!isPending(state.words.find((w) => w.id === wordId))) return;
                const words = state.words.map((w) => w.id !== wordId ? w :
                    { ...w, fetchStatus: 'failed', modified: Date.now() });
                commit({ ...state, words });
            }

            const failedWords = () => state.words.filter(isFailed);

            const setFailedWord = (wordId, change) => commit({
                ...state,
                words: state.words.map((w) => w.id !== wordId ? w : { ...w, ...change, modified: Date.now() }),
            });

            // Puts a Failed word back to waiting, so the fetcher asks again.
            function retryWord(wordId) {
                if (isFailed(state.words.find((w) => w.id === wordId))) setFailedWord(wordId, { fetchStatus: 'pending' });
            }

            // Saves a new spelling for a Failed word and sends it to be fetched
            // again. Returns { error } and changes nothing when the text is blank
            // or is another Word in the Deck (ignoring case).
            function fixSpelling(wordId, text) {
                const word = state.words.find((w) => w.id === wordId);
                if (!isFailed(word)) return {};
                text = text.trim();
                if (!text) return { error: 'Enter a word.' };
                if (state.words.some((w) => w.id !== wordId && w.deckId === word.deckId
                        && w.text.toLowerCase() === text.toLowerCase())) {
                    return { error: `"${text}" is already in this deck.` };
                }
                setFailedWord(wordId, { text, fetchStatus: 'pending' });
                return {};
            }

            function deleteFailedWord(wordId) {
                if (!isFailed(state.words.find((w) => w.id === wordId))) return;
                commit({
                    ...state,
                    words: state.words.filter((w) => w.id !== wordId),
                    cards: state.cards.filter((c) => c.wordId !== wordId),
                    tombstones: [...state.tombstones, { id: wordId, kind: 'word', deleted: Date.now() }],
                });
            }

            // Changes the text and Definition of a Word that has Cards. Both Cards
            // keep their schedules and the Definition is not refetched. Returns
            // { error } and changes nothing when either is blank or the text is
            // another Word in the Deck (ignoring case), or {}.
            function editWord(wordId, text, definition) {
                const word = state.words.find((w) => w.id === wordId);
                if (!word || word.fetchStatus !== 'done') return {};
                text = text.trim();
                definition = definition.trim();
                if (!text) return { error: 'Enter a word.' };
                if (!definition) return { error: 'Enter a definition.' };
                if (state.words.some((w) => w.id !== wordId && w.deckId === word.deckId
                        && w.text.toLowerCase() === text.toLowerCase())) {
                    return { error: `"${text}" is already in this deck.` };
                }
                commit({
                    ...state,
                    words: state.words.map((w) => w.id !== wordId ? w : { ...w, text, definition, modified: Date.now() }),
                });
                return {};
            }

            // Removes a Word with both its Cards, leaving a tombstone.
            function deleteWord(wordId) {
                commit({
                    ...state,
                    words: state.words.filter((w) => w.id !== wordId),
                    cards: state.cards.filter((c) => c.wordId !== wordId),
                    tombstones: [...state.tombstones, { id: wordId, kind: 'word', deleted: Date.now() }],
                });
            }

            // The Scheduler reads a Card's modified time in epoch seconds as `mod`.
            const toScheduler = (card) => ({ ...card, mod: Math.floor(card.modified / 1000) });
            const fromScheduler = ({ mod, ...card }, modified) => ({ ...card, modified });

            // The Deck's Cards for study. Only Words with Definitions are studied, so
            // Cards that synced in for a waiting or Failed word are left out.
            function deckCards(deckId) {
                const wordIds = new Set(state.words.filter((w) => w.deckId === deckId && w.fetchStatus === 'done').map((w) => w.id));
                return state.cards.filter((c) => wordIds.has(c.wordId)).map(toScheduler);
            }

            // The Deck's study queue: the one kept from the last build, as Grades consumed it,
            // or a new build when none is kept, the Study day changed or the clock went back.
            function currentQueue(deckId, cards, now) {
                const kept = queues[deckId];
                const fresh = kept && kept.day === Scheduler.studyDay(now) && kept.cutoff * 1000 <= now;
                const queue = fresh ? Scheduler.refreshQueue(kept, now) : Scheduler.buildQueue(cards, state.histories[deckId], now);
                queues[deckId] = queue;
                return queue;
            }

            // The Study day's queue for a Deck at `now` (epoch ms): the Scheduler's
            // counts, the Card to show with its four next intervals (null when
            // nothing is due), when the next learning Card is due today if none
            // can be shown yet, and `boundaryMs`, the next moment the queue can
            // change by itself: that Card coming within the learn-ahead limit, or
            // the 4 AM rollover.
            function studyQueue(deckId, now) {
                const cards = deckCards(deckId);
                const queue = currentQueue(deckId, cards, now);
                const top = queue.entries.length ? cards.find((c) => c.id === queue.entries[0].id) : null;
                const result = { counts: queue.counts, card: null, nextLearningMs: null, boundaryMs: 0 };
                const { nowSecs, nextDayAt } = Scheduler.timing(now);
                const cutoff = nowSecs + Scheduler.DEFAULT_OPTIONS.learnAheadSecs;
                const later = cards.filter((c) => c.queue === Scheduler.CardQueue.Learn && c.due > cutoff && c.due <= nextDayAt)
                    .map((c) => c.due);
                const nextLearn = later.length ? Math.min(...later) : null;
                result.boundaryMs = Math.min(nextDayAt, nextLearn === null ? Infinity : nextLearn - Scheduler.DEFAULT_OPTIONS.learnAheadSecs) * 1000;
                if (top) {
                    const word = state.words.find((w) => w.id === top.wordId);
                    const intervals = Scheduler.nextIntervals(top, now, { balancer: Scheduler.buildBalancer(cards, now) });
                    const [front, back] = top.ord === 0 ? [word.text, word.definition] : [word.definition, word.text];
                    result.card = { id: top.id, wordId: top.wordId, ord: top.ord, front, back, intervals };
                } else if (nextLearn !== null) {
                    result.nextLearningMs = nextLearn * 1000;
                }
                return result;
            }

            // The Deck row's New, Learning and Due counts.
            const deckCounts = (deckId) => studyQueue(deckId, Date.now()).counts;

            // Grades a Deck's Card with 1 Again, 2 Hard, 3 Good or 4 Easy at `now`,
            // and keeps what Undo needs to take it back.
            function grade(deckId, cardId, gradeNumber, now) {
                const cards = deckCards(deckId);
                const history = state.histories[deckId] || null;
                const queue = currentQueue(deckId, cards, now);
                const graded = Scheduler.gradeCard(cards, history, cardId, gradeNumber, now, { balancer: Scheduler.buildBalancer(cards, now) });
                const left = Scheduler.answerQueue(queue, graded.cards[0], now);
                const changed = new Map(graded.cards.map((c) => [c.id, fromScheduler(c, now)]));
                lastUndo = {
                    deckId, history, queue,
                    cards: graded.cards.map((c) => state.cards.find((s) => s.id === c.id)),
                };
                commit({
                    ...state,
                    cards: state.cards.map((c) => changed.get(c.id) || c),
                    histories: { ...state.histories, [deckId]: graded.history },
                });
                if (left) queues[deckId] = left;
            }

            // Takes back the last Grade: the Cards, the Study day's history and any
            // buried Sibling go back as they were, and the Card returns to the front of the
            // queue it left, as in Anki. One level: nothing is left to undo.
            function undo() {
                if (!lastUndo) return;
                const { deckId, cards, history, queue } = lastUndo;
                lastUndo = null;
                const back = new Map(cards.map((c) => [c.id, c]));
                const histories = { ...state.histories };
                if (history) histories[deckId] = history; else delete histories[deckId];
                commit({ ...state, cards: state.cards.map((c) => back.get(c.id) || c), histories });
                queues[deckId] = queue;
            }

            // Forgets the last Grade, as when Josh leaves the Deck.
            function clearUndo() {
                queues = {};
                if (!lastUndo) return;
                lastUndo = null;
                listeners.forEach((listener) => listener());
            }

            // Opens a Deck on the Flashcards tab, which remembers it.
            const openDeck = (deckId) => commit({ ...state, openDeckId: deckId });

            // Lets sync (js/sync.js) land what another device changed: `update`
            // takes the state and returns the next one.
            const applyCloud = (update) => commit(update(state));

            return {
                getState: () => state,
                applyCloud,
                subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
                addDeck,
                addWords,
                renameDeck,
                deleteDeck,
                pendingWords,
                setDefinition,
                setFailed,
                failedWords,
                retryWord,
                fixSpelling,
                setHandDefinition,
                deleteFailedWord,
                editWord,
                deleteWord,
                deckCounts,
                studyQueue,
                grade,
                openDeck,
                getUndo: () => lastUndo,
                undo,
                clearUndo,
            };
        })();

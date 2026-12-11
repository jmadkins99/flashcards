        // Owns the Decks and Cards, mirrored in localStorage. Names in the code
        // follow the glossary, but the stored records keep their older names so
        // that synced documents need no migration: the glossary's Card is the
        // stored Word { id, deckId, text (the Front), definition (the Back),
        // position, modified }, and the glossary's Direction is the stored Card,
        // starting as Anki's new Card as the Scheduler stores it: { id (a digit
        // string, which seeds fuzz), wordId, ord (0 Forward, 1 Reverse), type,
        // queue, due, interval, easeFactor, reps, lapses, remainingSteps,
        // modified }, both with due = the Card's position. A Deck is
        // { id, name, nextPosition, bothWays (Study both ways; absent on Decks
        // made before it, which count as on), modified (only once renamed) }. Each Deck
        // also keeps the Study day's history { day, newStudied, reviewStudied }
        // and the Store remembers which Deck the Flashcards tab has open.
        // Deleting a Deck or a Card leaves a tombstone
        // { id, kind: 'deck' | 'word', deleted } so that sync can make the
        // deletion stick.
        // Words saved while the dictionary was in use may still wait on a
        // Definition (fetchStatus 'pending') or have failed ('failed'): they
        // are dropped, with tombstones, as soon as they are loaded or synced in.
        // Such a tombstone is dated with the Word's own modified time, so a
        // finished copy that another device synced later (modified after it) wins
        // when it lands (see sync.js).
        // Words with a Definition carry on as Cards.
        function dropUnfinishedWords(state) {
            const unfinished = state.words.filter((w) => w.fetchStatus === 'pending' || w.fetchStatus === 'failed');
            if (!unfinished.length) return state;
            const gone = new Set(unfinished.map((w) => w.id));
            return {
                ...state,
                words: state.words.filter((w) => !gone.has(w.id)),
                cards: state.cards.filter((c) => !gone.has(c.wordId)),
                tombstones: [...state.tombstones, ...unfinished.map((w) => ({ id: w.id, kind: 'word', deleted: w.modified || 0 }))],
            };
        }

        const Store = (() => {
            const listeners = new Set();
            const read = (key) => JSON.parse(storage.getItem(key) || '[]');
            const stored = {
                decks: read('decks'), words: read('words'), cards: read('cards'), tombstones: read('tombstones'),
                histories: JSON.parse(storage.getItem('histories') || '{}'),
                openDeckId: JSON.parse(storage.getItem('openDeck') || 'null'),
            };
            let state = dropUnfinishedWords(stored);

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

            // Whether a Deck studies each Card both ways: a Deck without the
            // setting counts as on.
            const studiesBothWays = (deckId) => {
                const deck = state.decks.find((d) => d.id === deckId);
                return !deck || deck.bothWays !== false;
            };

            // Makes a Deck from a name and its Study both ways setting, holding
            // the Cards of `importText` (an Import file's text) when it has any.
            // Returns { error } and changes nothing, or { added, skipped }.
            function addDeck(name, bothWays, importText, shuffle) {
                name = name.trim();
                if (!name) return { error: 'Enter a deck name.' };
                if (state.decks.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
                    return { error: `A deck named "${name}" already exists.` };
                }
                const parsed = importText === undefined ? { cards: [], skipped: 0 } : parseImport(importText, [], shuffle);
                if (parsed.error) return { error: parsed.error };
                const deck = { id: newId(), name, nextPosition: 0, bothWays: !!bothWays };
                commit(withCards({ ...state, decks: [...state.decks, deck] }, deck.id, parsed.cards));
                return { added: parsed.cards.length, skipped: parsed.skipped };
            }

            // The state with these { front, back } Cards added to the Deck after
            // its existing Cards, each with its Forward Direction and,
            // when the Deck studies both ways, its Reverse one.
            function withCards(base, deckId, cards) {
                const deck = base.decks.find((d) => d.id === deckId);
                const words = cards.map(({ front, back }, i) =>
                    ({ id: newId(), deckId, text: front, definition: back, position: deck.nextPosition + i, modified: Date.now() }));
                return {
                    ...base,
                    decks: base.decks.map((d) => d.id === deckId ? { ...d, nextPosition: d.nextPosition + words.length } : d),
                    words: [...base.words, ...words],
                    cards: [...base.cards, ...words.flatMap((w) => deck.bothWays === false ? [newCard(w, 0)] : [newCard(w, 0), newCard(w, 1)])],
                };
            }

            // Adds the Cards of an Import file's text to a Deck. Returns { error }
            // and changes nothing, or { added, skipped }.
            function importCards(deckId, text, shuffle) {
                const fronts = state.words.filter((w) => w.deckId === deckId).map((w) => w.text);
                const parsed = parseImport(text, fronts, shuffle);
                if (parsed.error) return { error: parsed.error };
                commit(withCards(state, deckId, parsed.cards));
                return { added: parsed.cards.length, skipped: parsed.skipped };
            }

            // The refusal for a Card's Front and Back, or null: either side blank,
            // or the Front is another Card's Front in the Deck (ignoring case).
            function cardRefusal(deckId, exceptId, front, back) {
                if (!front) return 'Enter a front.';
                if (!back) return 'Enter a back.';
                if (state.words.some((w) => w.id !== exceptId && w.deckId === deckId
                        && w.text.toLowerCase() === front.toLowerCase())) {
                    return `"${front}" is already in this deck.`;
                }
                return null;
            }

            // Adds a Card to a Deck after its existing Cards, with its Forward Direction
            // and, when the Deck studies both ways, its Reverse one. Returns { error }
            // and changes nothing, or {}.
            function addCard(deckId, front, back) {
                front = front.trim();
                back = back.trim();
                const error = cardRefusal(deckId, null, front, back);
                if (error) return { error };
                commit(withCards(state, deckId, [{ front, back }]));
                return {};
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
            // made from the Word's id and the side, so two devices that make the
            // same Directions get the same ids and sync merges them into one.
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

            // Changes a Card's Front and Back. Both Directions keep their
            // schedules. Returns { error } and changes nothing when either side is
            // blank or the Front is another Card's in the Deck (ignoring case), or {}.
            function editCard(wordId, front, back) {
                const word = state.words.find((w) => w.id === wordId);
                if (!word) return {};
                front = front.trim();
                back = back.trim();
                const error = cardRefusal(word.deckId, wordId, front, back);
                if (error) return { error };
                commit({
                    ...state,
                    words: state.words.map((w) => w.id !== wordId ? w : { ...w, text: front, definition: back, modified: Date.now() }),
                });
                return {};
            }

            // Removes a Card with both its Directions, leaving a tombstone.
            function deleteCard(wordId) {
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

            // The Deck's Directions for study.
            function deckCards(deckId) {
                const wordIds = new Set(state.words.filter((w) => w.deckId === deckId).map((w) => w.id));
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
            const applyCloud = (update) => commit(dropUnfinishedWords(update(state)));

            if (state !== stored) commit(state);

            return {
                getState: () => state,
                applyCloud,
                subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
                addDeck,
                studiesBothWays,
                addCard,
                importCards,
                renameDeck,
                deleteDeck,
                editCard,
                deleteCard,
                deckCounts,
                studyQueue,
                grade,
                openDeck,
                getUndo: () => lastUndo,
                undo,
                clearUndo,
            };
        })();

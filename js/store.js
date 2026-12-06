        // Owns the Decks and Words, mirrored in localStorage. A Deck is
        // { id, name, nextPosition }; a Word is { id, deckId, text, definition,
        // fetchStatus, position, modified }: a Word waits on its Definition
        // (definition null, fetchStatus 'pending') until one is fetched, and is
        // a Failed word (fetchStatus 'failed') when the dictionary doesn't know
        // it. A Word with a Definition has exactly two Cards, starting as Anki's
        // new Card: { id, wordId, side: 'word' | 'definition', type, queue, due,
        // interval, ease, reps, lapses, remainingSteps, modified }, both with
        // due = the Word's position. Deleting a Deck or a Word leaves a tombstone
        // { id, kind: 'deck' | 'word', deleted } so that sync can make the
        // deletion stick.
        const NEW_CARDS_PER_DAY = 20;

        const Store = (() => {
            const listeners = new Set();
            const read = (key) => JSON.parse(storage.getItem(key) || '[]');
            let state = { decks: read('decks'), words: read('words'), cards: read('cards'), tombstones: read('tombstones') };

            const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

            function commit(next) {
                state = next;
                storage.setItem('decks', JSON.stringify(state.decks));
                storage.setItem('words', JSON.stringify(state.words));
                storage.setItem('cards', JSON.stringify(state.cards));
                storage.setItem('tombstones', JSON.stringify(state.tombstones));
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
                commit({ ...state, decks: state.decks.map((d) => d.id === deckId ? { ...d, name } : d) });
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
                commit({
                    decks: state.decks.filter((d) => d.id !== deckId),
                    words: state.words.filter((w) => w.deckId !== deckId),
                    cards: state.cards.filter((c) => !gone.has(c.wordId)),
                    tombstones,
                });
            }

            const newCard = (word, side) => ({
                id: newId(), wordId: word.id, side, type: 0, queue: 0, due: word.position,
                interval: 0, ease: 0, reps: 0, lapses: 0, remainingSteps: 0, modified: Date.now(),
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

            // Gives a waiting or Failed word its Definition and its two Cards,
            // at the Word's position.
            function giveDefinition(wordId, definition, allowed) {
                if (!allowed(state.words.find((w) => w.id === wordId))) return;
                const now = Date.now();
                const words = state.words.map((w) => w.id !== wordId ? w :
                    { ...w, definition, fetchStatus: 'done', modified: now });
                const word = words.find((w) => w.id === wordId);
                commit({ ...state, words, cards: [...state.cards, newCard(word, 'word'), newCard(word, 'definition')] });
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
                    tombstones: [...state.tombstones, { id: wordId, kind: 'word', deleted: Date.now() }],
                });
            }

            // The Deck row's counts. Only Words with Definitions have Cards, so
            // waiting and Failed words are left out. Nothing can be studied yet, so
            // Learning and Due are 0 until the Scheduler's counts replace this.
            function deckCounts(deckId) {
                const wordIds = new Set(state.words.filter((w) => w.deckId === deckId).map((w) => w.id));
                const fresh = state.cards.filter((c) => wordIds.has(c.wordId) && c.queue === 0).length;
                return { new: Math.min(fresh, NEW_CARDS_PER_DAY), learning: 0, due: 0 };
            }

            return {
                getState: () => state,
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
                deckCounts,
            };
        })();

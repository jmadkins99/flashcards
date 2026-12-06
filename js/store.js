        // Owns the Decks and Words, mirrored in localStorage. A Deck is
        // { id, name, nextPosition }; a Word is { id, deckId, text, definition,
        // fetchStatus, position, modified }: a Word waits on its Definition
        // (definition null, fetchStatus 'pending') until one is fetched, and is
        // a Failed word (fetchStatus 'failed') when the dictionary doesn't know
        // it. A Word with a Definition has exactly two Cards, starting as Anki's
        // new Card: { id, wordId, side: 'word' | 'definition', type, queue, due,
        // interval, ease, reps, lapses, remainingSteps, modified }, both with
        // due = the Word's position.
        const NEW_CARDS_PER_DAY = 20;

        const Store = (() => {
            const listeners = new Set();
            const read = (key) => JSON.parse(storage.getItem(key) || '[]');
            let state = { decks: read('decks'), words: read('words'), cards: read('cards') };

            const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

            function commit(next) {
                state = next;
                storage.setItem('decks', JSON.stringify(state.decks));
                storage.setItem('words', JSON.stringify(state.words));
                storage.setItem('cards', JSON.stringify(state.cards));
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

            // Gives a waiting Word its Definition and its two Cards.
            function setDefinition(wordId, definition) {
                if (!isPending(state.words.find((w) => w.id === wordId))) return;
                const now = Date.now();
                const words = state.words.map((w) => w.id !== wordId ? w :
                    { ...w, definition, fetchStatus: 'done', modified: now });
                const word = words.find((w) => w.id === wordId);
                commit({ ...state, words, cards: [...state.cards, newCard(word, 'word'), newCard(word, 'definition')] });
            }

            // Makes a waiting Word a Failed word, with no Cards.
            function setFailed(wordId) {
                if (!isPending(state.words.find((w) => w.id === wordId))) return;
                const words = state.words.map((w) => w.id !== wordId ? w :
                    { ...w, fetchStatus: 'failed', modified: Date.now() });
                commit({ ...state, words });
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
                pendingWords,
                setDefinition,
                setFailed,
                deckCounts,
            };
        })();

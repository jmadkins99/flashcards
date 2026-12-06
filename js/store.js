        // Owns the Decks and Words, mirrored in localStorage. A Deck is
        // { id, name, nextPosition }; a Word is { id, deckId, text, definition,
        // fetchStatus, position, modified }: a Word waits on its Definition
        // (definition null, fetchStatus 'pending') until one is fetched.
        const Store = (() => {
            const listeners = new Set();
            const read = (key) => JSON.parse(storage.getItem(key) || '[]');
            let state = { decks: read('decks'), words: read('words') };

            const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

            function commit(next) {
                state = next;
                storage.setItem('decks', JSON.stringify(state.decks));
                storage.setItem('words', JSON.stringify(state.words));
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
                commit({ decks: [...state.decks, deck], words: [...state.words, ...words] });
                return { added: words.length, skipped: parsed.skipped };
            }

            return {
                getState: () => state,
                subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
                addDeck,
            };
        })();

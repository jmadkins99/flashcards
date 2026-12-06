        // The Decks tab: the Add deck button, then the Decks alphabetically.
        function DecksTab() {
            const { useState, useEffect } = React;
            const [state, setState] = useState(Store.getState());
            const [adding, setAdding] = useState(false);
            const [notice, setNotice] = useState('');

            useEffect(() => Store.subscribe(() => setState(Store.getState())), []);

            const decks = state.decks.slice().sort((a, b) =>
                a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

            return (
                <div className="decks-tab">
                    {adding && (
                        <AddDeckModal
                            onClose={() => setAdding(false)}
                            onAdded={(message) => { setAdding(false); setNotice(message); }}
                        />
                    )}
                    <button
                        className="modal-btn primary add-deck-btn"
                        onClick={() => { setNotice(''); setAdding(true); }}
                    >Add deck</button>
                    {notice && <div className="deck-notice">{notice}</div>}
                    {decks.map((deck) => {
                        const counts = Store.deckCounts(deck.id);
                        return (
                            <div className="deck-row" key={deck.id}>
                                <div className="deck-name">{deck.name}</div>
                                <div className="deck-counts">
                                    New {counts.new} · Learning {counts.learning} · Due {counts.due}
                                </div>
                            </div>
                        );
                    })}
                </div>
            );
        }

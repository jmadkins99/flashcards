        // The Decks tab: the Add deck button, then the Decks alphabetically.
        function DecksTab({ onOpenDeck }) {
            const { useState, useEffect } = React;
            const [state, setState] = useState(Store.getState());
            const [adding, setAdding] = useState(false);
            // The Deck whose "⋯" menu is open, and the Deck and action of the open sheet.
            const [menuDeckId, setMenuDeckId] = useState(null);
            const [action, setAction] = useState(null);

            useEffect(() => Store.subscribe(() => setState(Store.getState())), []);

            const decks = state.decks.slice().sort((a, b) =>
                a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

            return (
                <div className="decks-tab">
                    {adding && (
                        <AddDeckModal onClose={() => setAdding(false)} />
                    )}
                    {action && action.type === 'add' && (
                        <AddCardsModal deck={action.deck} onClose={() => setAction(null)} />
                    )}
                    {action && action.type === 'rename' && (
                        <RenameDeckModal deck={action.deck} onClose={() => setAction(null)} />
                    )}
                    {action && action.type === 'delete' && (
                        <DeleteDeckModal deck={action.deck} onClose={() => setAction(null)} />
                    )}
                    <button
                        className="modal-btn primary add-deck-btn"
                        onClick={() => setAdding(true)}
                    >Add deck</button>
                    {decks.map((deck) => {
                        const counts = Store.deckCounts(deck.id);
                        return (
                            <div className="deck-row" key={deck.id}>
                                <div
                                    className="deck-row-main"
                                    role="button"
                                    onClick={() => { Store.openDeck(deck.id); onOpenDeck(); }}
                                >
                                    <div className="deck-name">{deck.name}</div>
                                    <div className="deck-counts">
                                        New {counts.new} · Learning {counts.learning} · Due {counts.due}
                                    </div>
                                </div>
                                <button
                                    className="deck-btn"
                                    onClick={() => { setMenuDeckId(null); setAction({ type: 'add', deck }); }}
                                >Add cards</button>
                                <button
                                    className="deck-btn deck-menu-btn"
                                    aria-label={`More for ${deck.name}`}
                                    onClick={() => setMenuDeckId(menuDeckId === deck.id ? null : deck.id)}
                                >⋯</button>
                                {menuDeckId === deck.id && (
                                    <div className="deck-menu">
                                        <button
                                            className="deck-btn"
                                            onClick={() => { setMenuDeckId(null); setAction({ type: 'rename', deck }); }}
                                        >Rename</button>
                                        <button
                                            className="deck-btn"
                                            onClick={() => { setMenuDeckId(null); setAction({ type: 'delete', deck }); }}
                                        >Delete</button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            );
        }

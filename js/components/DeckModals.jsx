        // Add cards: a Front and a Back for an existing Deck. Add saves the Card,
        // clears both boxes and puts the cursor back in Front, with the sheet left
        // open until Done. A refused Card keeps what was typed, with the reason
        // under the boxes.
        function AddCardsModal({ deck, onClose }) {
            const { useState, useRef } = React;
            const [front, setFront] = useState('');
            const [back, setBack] = useState('');
            const [error, setError] = useState('');
            const [shuffle, setShuffle] = useState(true);
            const [imported, setImported] = useState('');
            const frontRef = useRef(null);

            const submit = () => {
                const result = Store.addCard(deck.id, front, back);
                if (result.error) { setError(result.error); return; }
                setFront('');
                setBack('');
                setError('');
                frontRef.current.focus();
            };

            const importText = (text) => {
                const result = Store.importCards(deck.id, text, shuffle);
                setImported('');
                setError(result.error || '');
                if (!result.error) {
                    const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
                    setImported(`Added ${plural(result.added, 'card')}, skipped ${plural(result.skipped, 'duplicate')}.`);
                }
            };

            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Add cards to {deck.name}</div>
                        <textarea
                            ref={frontRef}
                            className="input-field card-box"
                            placeholder="Front"
                            aria-label="Front"
                            value={front}
                            onChange={(e) => setFront(e.target.value)}
                        />
                        <textarea
                            className="input-field card-box"
                            placeholder="Back"
                            aria-label="Back"
                            value={back}
                            onChange={(e) => setBack(e.target.value)}
                        />
                        <ImportPicker shuffle={shuffle} onShuffle={setShuffle} onText={importText} />
                        {imported && <div className="modal-text import-result">{imported}</div>}
                        {error && <div className="form-error">{error}</div>}
                        <button className="modal-btn primary" onClick={submit}>Add</button>
                        <button className="modal-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            );
        }

        // Rename: a refused name keeps what was typed, with the reason under the box.
        function RenameDeckModal({ deck, onClose }) {
            const { useState } = React;
            const [name, setName] = useState(deck.name);
            const [error, setError] = useState('');

            const submit = () => {
                const result = Store.renameDeck(deck.id, name);
                if (result.error) { setError(result.error); return; }
                onClose();
            };

            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Rename deck</div>
                        <input
                            className="input-field"
                            type="text"
                            aria-label="Deck name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                        {error && <div className="form-error">{error}</div>}
                        <button className="modal-btn primary" onClick={submit}>Rename</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
                    </div>
                </div>
            );
        }

        function DeleteDeckModal({ deck, onClose }) {
            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Delete {deck.name}?</div>
                        <p className="modal-text">This removes the deck with all its cards.</p>
                        <button className="modal-btn danger" onClick={() => { Store.deleteDeck(deck.id); onClose(); }}>Delete</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
                    </div>
                </div>
            );
        }

        // Edit sheet: a Card's Front and Back, with Delete card behind a confirm.
        // A refused save keeps what was typed, with the reason under it.
        function EditCardModal({ word, onClose }) {
            const { useState } = React;
            const [front, setFront] = useState(word.text);
            const [back, setBack] = useState(word.definition);
            const [error, setError] = useState('');
            const [confirming, setConfirming] = useState(false);

            const save = () => {
                const result = Store.editCard(word.id, front, back);
                if (result.error) { setError(result.error); return; }
                onClose();
            };

            if (confirming) {
                return (
                    <div className="modal-overlay">
                        <div className="modal">
                            <div className="modal-title">Delete {word.text}?</div>
                            <p className="modal-text">{Store.studiesBothWays(word.deckId) ? 'This removes the card and its reverse.' : 'This removes the card.'}</p>
                            <button className="modal-btn danger" onClick={() => { Store.deleteCard(word.id); onClose(); }}>Delete</button>
                            <button className="modal-btn" onClick={() => setConfirming(false)}>Cancel</button>
                        </div>
                    </div>
                );
            }
            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Edit card</div>
                        <textarea
                            className="input-field card-box"
                            aria-label="Front"
                            value={front}
                            onChange={(e) => setFront(e.target.value)}
                        />
                        <textarea
                            className="input-field card-box"
                            aria-label="Back"
                            value={back}
                            onChange={(e) => setBack(e.target.value)}
                        />
                        {error && <div className="form-error">{error}</div>}
                        <button className="modal-btn primary" onClick={save}>Save</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
                        <button className="modal-btn danger" onClick={() => setConfirming(true)}>Delete card</button>
                    </div>
                </div>
            );
        }

        // Add words: a Paste for an existing Deck, under the same rules as Add deck.
        function AddWordsModal({ deck, onClose, onAdded }) {
            const { useState } = React;
            const [paste, setPaste] = useState('');
            const [error, setError] = useState('');

            const submit = () => {
                const result = Store.addWords(deck.id, paste);
                if (result.error) { setError(result.error); return; }
                onAdded(`Added ${result.added}, skipped ${result.skipped} duplicates`);
            };

            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Add words to {deck.name}</div>
                        <textarea
                            className="input-field paste-box"
                            placeholder="One word per line"
                            aria-label="Words"
                            value={paste}
                            onChange={(e) => setPaste(e.target.value)}
                        />
                        {error && <div className="form-error">{error}</div>}
                        <button className="modal-btn primary" onClick={submit}>Add</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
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
                        <p className="modal-text">This removes the deck with all its words and cards.</p>
                        <button className="modal-btn danger" onClick={() => { Store.deleteDeck(deck.id); onClose(); }}>Delete</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
                    </div>
                </div>
            );
        }

        // Edit sheet: a Word's text and Definition, with Delete word behind a
        // confirm. A refused save keeps what was typed, with the reason under it.
        function EditWordModal({ word, onClose }) {
            const { useState } = React;
            const [text, setText] = useState(word.text);
            const [definition, setDefinition] = useState(word.definition);
            const [error, setError] = useState('');
            const [confirming, setConfirming] = useState(false);

            const save = () => {
                const result = Store.editWord(word.id, text, definition);
                if (result.error) { setError(result.error); return; }
                onClose();
            };

            if (confirming) {
                return (
                    <div className="modal-overlay">
                        <div className="modal">
                            <div className="modal-title">Delete {word.text}?</div>
                            <p className="modal-text">This removes the word and both its cards.</p>
                            <button className="modal-btn danger" onClick={() => { Store.deleteWord(word.id); onClose(); }}>Delete</button>
                            <button className="modal-btn" onClick={() => setConfirming(false)}>Cancel</button>
                        </div>
                    </div>
                );
            }
            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Edit word</div>
                        <input
                            className="input-field"
                            type="text"
                            aria-label="Word"
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                        />
                        <textarea
                            className="input-field definition-box"
                            aria-label="Definition"
                            value={definition}
                            onChange={(e) => setDefinition(e.target.value)}
                        />
                        {error && <div className="form-error">{error}</div>}
                        <button className="modal-btn primary" onClick={save}>Save</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
                        <button className="modal-btn danger" onClick={() => setConfirming(true)}>Delete word</button>
                    </div>
                </div>
            );
        }

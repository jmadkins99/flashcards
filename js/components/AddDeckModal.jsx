        // Add deck: a name, and optionally an Import file whose Cards the Deck
        // starts with. A refusal (the name, or a bad Import) keeps what was typed,
        // with the reason under the box, and makes no Deck.
        function AddDeckModal({ onClose }) {
            const { useState } = React;
            const [name, setName] = useState('');
            const [error, setError] = useState('');
            const [file, setFile] = useState(null);
            const [shuffle, setShuffle] = useState(true);

            const submit = () => {
                const result = file ? Store.addDeck(name, file.text, shuffle) : Store.addDeck(name);
                if (result.error) { setError(result.error); return; }
                onClose();
            };

            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Add deck</div>
                        <input
                            className="input-field"
                            type="text"
                            placeholder="Deck name"
                            aria-label="Deck name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                        <ImportPicker shuffle={shuffle} onShuffle={setShuffle} fileName={file && file.name}
                            onText={(text, name) => setFile({ text, name })} />
                        {error && <div className="form-error">{error}</div>}
                        <button className="modal-btn primary" onClick={submit}>Add</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
                    </div>
                </div>
            );
        }

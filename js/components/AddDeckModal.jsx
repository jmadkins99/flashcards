        // Add deck: a name, and optionally an Import file whose Cards the Deck
        // starts with. A refusal (the name, or a bad Import) keeps what was typed,
        // with the reason under the box, and makes no Deck. A Deck made from a file
        // leaves the sheet open with the Import's counts until Done; one made
        // without a file closes it straight away.
        function AddDeckModal({ onClose }) {
            const { useState } = React;
            const [name, setName] = useState('');
            const [bothWays, setBothWays] = useState(false);
            const [error, setError] = useState('');
            const [file, setFile] = useState(null);
            const [shuffle, setShuffle] = useState(true);
            const [reading, setReading] = useState(false);
            const [imported, setImported] = useState('');

            const submit = () => {
                const result = file ? Store.addDeck(name, bothWays, file.text, shuffle) : Store.addDeck(name, bothWays);
                if (result.error) { setError(result.error); return; }
                if (file) setImported(importMessage(result));
                else onClose();
            };

            if (imported) return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Add deck</div>
                        <div className="modal-text import-result">{imported}</div>
                        <button className="modal-btn primary" onClick={onClose}>Done</button>
                    </div>
                </div>
            );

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
                        <label className="switch-row">
                            <input
                                type="checkbox"
                                aria-label="Study both ways"
                                checked={bothWays}
                                onChange={(e) => setBothWays(e.target.checked)}
                            />
                            Study both ways
                        </label>
                        <ImportPicker shuffle={shuffle} onShuffle={setShuffle} fileName={file && file.name}
                            onReading={setReading} onText={(text, name) => setFile({ text, name })} />
                        {error && <div className="form-error">{error}</div>}
                        <button className="modal-btn primary" disabled={reading} onClick={submit}>Add</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
                    </div>
                </div>
            );
        }

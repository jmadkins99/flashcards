        // Add deck: a name and a Paste. A refused Paste or name keeps what was
        // typed, with the reason under the boxes.
        function AddDeckModal({ onClose, onAdded }) {
            const { useState } = React;
            const [name, setName] = useState('');
            const [paste, setPaste] = useState('');
            const [error, setError] = useState('');

            const submit = () => {
                const result = Store.addDeck(name, paste);
                if (result.error) { setError(result.error); return; }
                onAdded(`Added ${result.added}, skipped ${result.skipped} duplicates`);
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

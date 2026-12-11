        // Add deck: a name and the Study both ways switch, which start an empty Deck. A refused name keeps
        // what was typed, with the reason under the box.
        function AddDeckModal({ onClose }) {
            const { useState } = React;
            const [name, setName] = useState('');
            const [bothWays, setBothWays] = useState(false);
            const [error, setError] = useState('');

            const submit = () => {
                const result = Store.addDeck(name, bothWays);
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
                        <label className="switch-row">
                            <input
                                type="checkbox"
                                aria-label="Study both ways"
                                checked={bothWays}
                                onChange={(e) => setBothWays(e.target.checked)}
                            />
                            Study both ways
                        </label>
                        {error && <div className="form-error">{error}</div>}
                        <button className="modal-btn primary" onClick={submit}>Add</button>
                        <button className="modal-btn" onClick={onClose}>Cancel</button>
                    </div>
                </div>
            );
        }

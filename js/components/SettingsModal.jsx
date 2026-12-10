        // One Failed word: Retry, an editable spelling (saving refetches), a
        // hand-typed Definition and Delete. A refused save shows why.
        function FailedWordRow({ word, deckName }) {
            const { useState } = React;
            const [spelling, setSpelling] = useState(word.text);
            const [definition, setDefinition] = useState('');
            const [error, setError] = useState('');

            const save = (result) => setError(result.error || '');

            return (
                <div className="failed-word">
                    <div className="failed-word-name">{word.text}</div>
                    <div className="failed-word-deck">{deckName}</div>
                    <input
                        className="input-field"
                        type="text"
                        aria-label="Spelling"
                        value={spelling}
                        onChange={(e) => setSpelling(e.target.value)}
                    />
                    <button className="modal-btn" onClick={() => save(Store.fixSpelling(word.id, spelling))}>
                        Save spelling
                    </button>
                    <textarea
                        className="input-field definition-box"
                        placeholder="Type a definition"
                        aria-label="Definition"
                        value={definition}
                        onChange={(e) => setDefinition(e.target.value)}
                    />
                    <button className="modal-btn" onClick={() => save(Store.setHandDefinition(word.id, definition))}>
                        Save definition
                    </button>
                    {error && <div className="form-error">{error}</div>}
                    <button className="modal-btn" onClick={() => Store.retryWord(word.id)}>Retry</button>
                    <button className="modal-btn" onClick={() => Store.deleteFailedWord(word.id)}>Delete</button>
                </div>
            );
        }

        // Sign in with Google / Sign out. Shown only when sync is on (the live
        // site, or a developer's opt-in on the emulators); each reloads the page.
        function AccountSection() {
            const { useState, useEffect } = React;
            const [status, setStatus] = useState('off');
            useEffect(() => { cloudSync.ready.then(setStatus); }, []);
            if (status === 'off') return null;
            return (
                <div className="account">
                    <div className="settings-heading">Sync</div>
                    {status === 'signed-in' ? (
                        <React.Fragment>
                            {cloudSync.email && <div className="account-email">Signed in as {cloudSync.email}</div>}
                            <button className="modal-btn" onClick={() => cloudSync.signOut()}>Sign out</button>
                        </React.Fragment>
                    ) : (
                        <button className="modal-btn" onClick={() => cloudSync.signIn()}>Sign in with Google</button>
                    )}
                </div>
            );
        }

        function SettingsModal({ onClose }) {
            const { useState, useEffect } = React;
            const [state, setState] = useState(Store.getState());
            useEffect(() => Store.subscribe(() => setState(Store.getState())), []);

            const failed = Store.failedWords();
            const deckName = (id) => state.decks.find((d) => d.id === id)?.name || '';

            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Settings</div>
                        {failed.length > 0 && (
                            <div className="failed-words">
                                <div className="settings-heading">Failed words</div>
                                {failed.map((w) => (
                                    <FailedWordRow key={w.id} word={w} deckName={deckName(w.deckId)} />
                                ))}
                            </div>
                        )}
                        <AccountSection />
                        <div className="settings-credit">Definitions: Wiktionary, CC BY-SA</div>
                        <button className="modal-btn" onClick={onClose}>Close</button>
                    </div>
                </div>
            );
        }

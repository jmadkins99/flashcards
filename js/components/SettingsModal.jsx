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
            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Settings</div>
                        <AccountSection />
                        <button className="modal-btn" onClick={onClose}>Close</button>
                    </div>
                </div>
            );
        }

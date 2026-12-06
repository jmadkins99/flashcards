        function SettingsModal({ onClose }) {
            return (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-title">Settings</div>
                        <button className="modal-btn" onClick={onClose}>Close</button>
                    </div>
                </div>
            );
        }

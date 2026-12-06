        // localStorage is namespaced by the path the app is served from, so the
        // live site and a local server never share data: served from localhost
        // the namespace is flashcards-local:, and the local tab never touches
        // the live flashcards: data.
        const APP_NAMESPACE = (() => {
            if (window.location.pathname.includes('/flashcards/')) return 'flashcards:';
            return 'flashcards-local:';
        })();

        const storage = {
            getItem: (key) => localStorage.getItem(APP_NAMESPACE + key),
            setItem: (key, value) => localStorage.setItem(APP_NAMESPACE + key, value),
            removeItem: (key) => localStorage.removeItem(APP_NAMESPACE + key),
        };

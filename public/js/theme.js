// All same-origin modules share the existing Stockroom theme preference.
(() => {
    const key = 'stockroom-theme';
    const root = document.documentElement;

    function savedTheme() {
        try {
            return localStorage.getItem(key) === 'dark' ? 'dark' : 'light';
        } catch {
            return 'light';
        }
    }

    function applyTheme(theme) {
        const dark = theme === 'dark';
        root.dataset.theme = dark ? 'dark' : 'light';
        document.body?.classList.toggle('dark', dark);
        for (const button of document.querySelectorAll('[data-theme-toggle]')) {
            const action = dark ? 'Light mode' : 'Dark mode';
            button.querySelector('[data-theme-label]').textContent = action;
            button.querySelector('use').setAttribute('href', '/stockroom/assets/icons.svg?v=2#' + (dark ? 'sun' : 'moon'));
            button.setAttribute('aria-pressed', String(dark));
            button.title = 'Switch to ' + action.toLowerCase();
        }
    }

    function initialize() {
        applyTheme(savedTheme());
        for (const button of document.querySelectorAll('[data-theme-toggle]')) {
            button.addEventListener('click', () => {
                const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
                applyTheme(theme);
                try {
                    localStorage.setItem(key, theme);
                } catch (error) {
                    console.warn('Theme preference could not be saved.', error);
                }
            });
        }
    }

    applyTheme(savedTheme());
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize, { once: true });
    } else {
        initialize();
    }

    // Changes in a Goods/Warehouse iframe or another tab update this page.
    window.addEventListener('storage', (event) => {
        if (event.key === key || event.key === null) {
            applyTheme(savedTheme());
        }
    });
})();

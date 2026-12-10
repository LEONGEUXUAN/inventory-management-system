// Same-origin workspace: role display only, never an unlock control.
(() => {
    const embed = new URLSearchParams(location.search).get('embed');
    if (!['goods', 'warehouse'].includes(embed))
        return;
    document.body.classList.add('stockroom-embedded', 'staff-role');
    const label = document.createElement('span');
    label.id = 'sessionRole';
    label.className = 'session-role';
    label.textContent = 'Checking role…';
    document.querySelector('main > header').append(label);
})();

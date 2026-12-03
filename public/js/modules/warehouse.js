/** Warehouse Location Management. Keep the original working module in a same-origin isolated workspace. */
export function renderWarehouse(container) {
    container.innerHTML = `
    <iframe class="stockroom-iframe" title="Warehouse Location Management"
      src="/stockroom/?embed=warehouse" loading="eager"></iframe>
  `;
    const frame = container.querySelector('iframe');
    frame.addEventListener('load', () => {
        // The original module is same-origin; resize the embedded workspace to avoid
        // two competing scrollbars. All original API/permission logic stays unchanged.
        try {
            const doc = frame.contentDocument;
            const resize = () => {
                if (!frame.isConnected)
                    return;
                const height = Math.max(740, Math.min(30000, Math.ceil(Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight))));
                if (frame.style.height !== `${height}px`)
                    frame.style.height = `${height}px`;
            };
            resize();
            if ('ResizeObserver' in window) {
                const observer = new ResizeObserver(resize);
                observer.observe(doc.body);
                // Discard observer after the iframe is removed from the route.
                const cleanup = new MutationObserver(() => {
                    if (!frame.isConnected) {
                        observer.disconnect();
                        cleanup.disconnect();
                    }
                });
                cleanup.observe(container, { childList: true });
            }
        } catch (error) {
            console.warn('Embedded workspace sizing unavailable:', error);
        }
    });
}

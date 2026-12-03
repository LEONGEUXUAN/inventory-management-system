// Reserved for team implementation.
function showTransactionPage(page) {
    get('transactionsTitle').textContent = page === 'reports' ? 'Reports & Analytics' : 'Stock Transactions';
}

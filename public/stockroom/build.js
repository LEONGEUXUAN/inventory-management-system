// Rebuild index.html after editing a module HTML file.
// Uses only Node.js built-in modules. No Python or extra packages needed.
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const names = ['goods', 'warehouse', 'users', 'suppliers', 'transactions', 'feedback', 'settings'];
const start = '<!-- MODULES_START -->';
const end = '<!-- MODULES_END -->';
const index = path.join(root, 'index.html');

try {
    const html = fs.readFileSync(index, 'utf8');
    const first = html.indexOf(start);
    const last = html.indexOf(end);
    if (first === -1 || last < first + start.length ||
        html.indexOf(start, first + start.length) !== -1 ||
        html.indexOf(end, last + end.length) !== -1) {
        throw new Error('index.html must contain one matching MODULES_START / MODULES_END pair.');
    }

    // Read all files before changing index.html. A missing file stops the build.
    const fragments = names.map(name => {
        const file = path.join(root, 'modules', name, name + '.html');
        return fs.readFileSync(file, 'utf8').trim();
    });
    const eol = html.includes('\r\n') ? '\r\n' : '\n';
    const merged = fragments.join('\n').replace(/\r\n/g, '\n').replace(/\n/g, eol);
    const result = html.slice(0, first + start.length) + eol + merged + eol + html.slice(last);

    // Do not rewrite an unchanged index.html.
    if (result !== html) fs.writeFileSync(index, result, 'utf8');
    console.log('Stockroom index.html rebuilt.');
} catch (error) {
    console.error('Build failed:', error.message);
    process.exitCode = 1;
}

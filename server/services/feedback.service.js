// Feedback module API logic. Reuses the transaction helpers from goods.js.
// Feedback is independent of goods and layout, so it only locks its own ID sequence row.
const crypto = require('node:crypto');
const {tx, query, fail} = require('./goods.service');

const STATUSES = ['Pending', 'Approved', 'Denied'];
const SETUP_HINT = ' Run database/07_feedback.sql as root in MySQL Workbench once.';
const ID_PATTERN = /^F\d{3,9}$/;

function feedbackRecord(r) {
    const f = {
        id: r.feedback_id,
        submittedBy: r.submitted_by,
        description: r.description,
        status: r.status,
        submittedAt: r.submitted_at instanceof Date ? r.submitted_at.toISOString() : String(r.submitted_at)
    };
    // Same optimistic-locking idea as goods: an edit is refused if the row changed meanwhile.
    f.version = crypto.createHash('sha256').update(JSON.stringify(f)).digest('hex');
    return f;
}

// A missing table or grant is a setup problem, not a bad request. Say so clearly.
function setupError(e) {
    const code = e && e.code;
    if (code === 'ER_NO_SUCH_TABLE') return Object.assign(new Error('Feedback table not found.' + SETUP_HINT), {status: 503});
    if (code === 'ER_TABLEACCESS_DENIED_ERROR') return Object.assign(new Error('The database account cannot access the feedback table.' + SETUP_HINT), {status: 503});
    return e;
}

function validate(body) {
    if (!body || typeof body !== 'object') fail('Invalid feedback data.');
    const submittedBy = typeof body.submittedBy === 'string' ? body.submittedBy.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const status = body.status === undefined ? 'Pending' : body.status;
    if (!submittedBy || submittedBy.length > 100) fail('Enter who submitted the feedback (1–100 characters).');
    if (!description || description.length > 255) fail('Enter a description (1–255 characters).');
    if (!STATUSES.includes(status)) fail('Invalid feedback status.');
    return [submittedBy, description, status];
}

async function listFeedback(db) {
    try {
        const [rows] = await db.query('SELECT feedback_id,submitted_by,description,submitted_at,status FROM feedback ORDER BY submitted_at DESC, feedback_id DESC');
        return rows.map(feedbackRecord);
    } catch (e) { throw setupError(e); }
}

async function changeFeedback(db, action, id, body) {
    const values = action === 'delete' ? null : validate(body);
    if (action !== 'create' && !ID_PATTERN.test(String(id))) fail('Feedback not found. Refresh the list.', 404);
    try {
        return await tx(db, async c => {
            if (action === 'create') {
                const seq = (await query(c, "SELECT next_number FROM id_sequence WHERE entity='feedback' FOR UPDATE"))[0];
                if (!seq) fail('Missing feedback ID sequence.' + SETUP_HINT, 409);
                let n = Number(seq.next_number);
                if (!Number.isSafeInteger(n) || n < 1) fail('Invalid ID sequence.', 409);
                let newId;
                do { newId = 'F' + String(n++).padStart(3, '0'); }
                while ((await query(c, 'SELECT feedback_id FROM feedback WHERE feedback_id=?', [newId])).length);
                const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
                if (!/^U\d{3}$/.test(userId)) fail('A valid signed-in user is required.');
                await query(c, 'INSERT INTO feedback (feedback_id,FeedbackID,UserID,submitted_by,Description,Status) VALUES (?,?,?,?,?,?)', [newId, newId, userId, ...values]);
                await query(c, "UPDATE id_sequence SET next_number=? WHERE entity='feedback'", [n]);
                return {id: newId};
            }
            const old = (await query(c, 'SELECT * FROM feedback WHERE feedback_id=? FOR UPDATE', [id]))[0];
            if (!old) fail('Feedback not found. Refresh the list.', 404);
            if (body?.version !== feedbackRecord(old).version) fail('This feedback was changed since you opened it. Refresh before editing.', 409);
            if (action === 'delete') {
                await query(c, 'DELETE FROM feedback WHERE feedback_id=?', [id]);
                return {id};
            }
            await query(c, 'UPDATE feedback SET submitted_by=?,description=?,status=? WHERE feedback_id=?', [...values, id]);
            return {id};
        });
    } catch (e) { throw setupError(e); }
}

module.exports = {listFeedback, changeFeedback, feedbackRecord, validate};

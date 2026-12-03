// Independent original Stockroom schema, using the same MySQL server credentials.
// NEVER point it at ims_db. The original and team schemas have incompatible tables.
const mysql = require("mysql2/promise");
const pool = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.STOCKROOM_DB_NAME || "stockroom",
    waitForConnections: true,
    connectionLimit: 4,
    connectTimeout: 5000
});
module.exports = pool;

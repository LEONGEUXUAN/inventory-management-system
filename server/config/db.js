
const mysql = require("mysql2/promise");

const database = process.env.DB_NAME || "ims_integration";
const host = process.env.DB_HOST || "localhost";

// Database connection pool
const pool = mysql.createPool({
    host: host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: database,

    // Allow RSA public key retrieval for local development only.
    allowPublicKeyRetrieval: host === "localhost" || host === "127.0.0.1",

    waitForConnections: true,
    connectionLimit: 10
});

module.exports = pool;

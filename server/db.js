import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// In production/docker, we might want to store data in /app/data
const isProduction = process.env.NODE_ENV === 'production';
const dataDir = isProduction ? '/app/data' : path.join(__dirname, '..');
const dbPath = path.join(dataDir, 'database.sqlite');

// Ensure directory exists
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

export async function initDb() {
    const db = await open({
        filename: dbPath,
        driver: sqlite3.Database
    });

    await db.exec(`
        CREATE TABLE IF NOT EXISTS trips (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            locations_json TEXT NOT NULL,
            route_json TEXT,
            profile TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Robust Migration check for route_json column
    const tableInfo = await db.all("PRAGMA table_info(trips)");
    const hasRouteJson = tableInfo.some(column => column.name === 'route_json');
    
    if (!hasRouteJson) {
        console.log('⚠️ route_json column missing. Migrating database...');
        try {
            await db.exec('ALTER TABLE trips ADD COLUMN route_json TEXT');
            console.log('✅ Database migrated: Added route_json column.');
        } catch (e) {
            console.error('❌ Migration failed:', e);
        }
    }

    return db;
}

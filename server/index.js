import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDb } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = process.env.PORT || 3001;
const isProduction = process.env.NODE_ENV === 'production';

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

let db;
initDb().then(database => {
    db = database;
    console.log(`✅ SQLite Database ready (Mode: ${isProduction ? 'Production' : 'Development'})`);
}).catch(err => {
    console.error('❌ Failed to initialize database:', err);
    process.exit(1);
});

// API Endpoints
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.get('/api/trips', async (req, res) => {
    if (!db) return res.status(503).json({ error: 'Database not ready' });
    try {
        const trips = await db.all('SELECT * FROM trips ORDER BY created_at DESC');
        res.json(trips.map(t => ({
            ...t,
            locations: JSON.parse(t.locations_json),
            route: t.route_json ? JSON.parse(t.route_json) : null
        })));
    } catch (error) {
        console.error('GET /api/trips error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/trips', async (req, res) => {
    if (!db) return res.status(503).json({ error: 'Database not ready' });
    const { name, locations, profile, route } = req.body;
    try {
        const result = await db.run(
            'INSERT INTO trips (name, locations_json, route_json, profile) VALUES (?, ?, ?, ?)',
            [name, JSON.stringify(locations), JSON.stringify(route), profile]
        );
        console.log(`Saved trip: ${name}`);
        res.status(201).json({ id: result.lastID, name, locations, profile, route });
    } catch (error) {
        console.error('POST /api/trips error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/trips/:id', async (req, res) => {
    if (!db) return res.status(503).json({ error: 'Database not ready' });
    try {
        await db.run('DELETE FROM trips WHERE id = ?', req.params.id);
        res.status(204).send();
    } catch (error) {
        console.error('DELETE /api/trips error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Production: Serve the frontend
if (isProduction) {
    const distPath = path.join(__dirname, '../dist');
    app.use(express.static(distPath));
    
    // Catch-all to serve index.html for SPA routing
    app.get(/.*/, (req, res) => {
        if (!req.path.startsWith('/api/')) {
            res.sendFile(path.join(distPath, 'index.html'));
        }
    });
}

app.listen(port, '0.0.0.0', () => {
    console.log(`🚀 Server running on http://0.0.0.0:${port}`);
});

import express from 'express';
import cors from 'cors';
import path from 'path';
import axios from 'axios';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { initDb } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// --- 1. Robust .env Loader ---
const loadEnv = () => {
    const envPath = path.join(__dirname, '../.env');
    try {
        if (typeof process.loadEnvFile === 'function') {
            process.loadEnvFile(envPath);
            console.log('📝 .env loaded using process.loadEnvFile');
        } else if (fs.existsSync(envPath)) {
            const envConfig = fs.readFileSync(envPath, 'utf8');
            envConfig.split('\n').forEach(line => {
                const parts = line.split('=');
                if (parts.length >= 2) {
                    const key = parts[0].trim();
                    const value = parts.slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
                    process.env[key] = value;
                }
            });
            console.log('📝 .env loaded manually via fs.readFileSync');
        } else {
            console.warn('⚠️ .env file not found at:', envPath);
        }
    } catch (e) {
        console.warn('⚠️ Environment loading issue:', e.message);
    }
};

loadEnv();

// --- 2. Startup Verification ---
if (process.env.KIMI_API_KEY && !process.env.KIMI_API_KEY.includes('your_kimi_api_key')) {
    console.log('✅ KIMI_API_KEY is configured.');
} else {
    console.warn('❌ KIMI_API_KEY is missing or invalid in env!');
}

// --- 3. Express App Setup ---
const app = express();
const port = process.env.PORT || 3001;
const isProduction = process.env.NODE_ENV === 'production';

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

let db;

// --- 4. API Endpoints ---
app.get('/api/health', (req, res) => res.json({ status: 'ok', serverTime: new Date().toISOString() }));

// Trips API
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

// --- Helpers for Human-friendly AI ---
const getDirName = (deg) => {
    const directions = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
    return directions[Math.round(deg / 45) % 8];
};

const getWeatherText = (code) => {
    if (code <= 3) return "晴朗或多云";
    if (code <= 48) return "有雾或雾霾";
    if (code <= 55) return "有毛毛雨";
    if (code <= 65) return "有阵雨";
    if (code <= 77) return "有小雪";
    if (code <= 82) return "有阵雨";
    if (code <= 99) return "有雷阵雨";
    return "天气平稳";
};

// AI Analysis Endpoint
app.post('/api/weather', async (req, res) => {
    const { points } = req.body;
    const apiKey = process.env.QWEATHER_API_KEY;

    if (!apiKey) {
        return res.status(400).json({ error: '请先在 .env 文件中配置有效的 QWEATHER_API_KEY' });
    }

    try {
        const baseUrl = 'https://devapi.qweather.com/v7/weather/24h';
        const weatherPromises = points.map(async (p) => {
            const response = await axios.get(baseUrl, {
                params: {
                    location: `${p.lon.toFixed(2)},${p.lat.toFixed(2)}`,
                    key: apiKey
                },
                timeout: 10000
            });
            if (response.data.code !== '200') {
                throw new Error(`QWeather API error: ${response.data.code}`);
            }
            return response.data;
        });

        const results = await Promise.all(weatherPromises);
        res.json(results);
    } catch (error) {
        console.error('Weather API Error:', error.response?.data || error.message);
        res.status(500).json({ error: '获取天气数据失败，请检查 QWEATHER_API_KEY 或网络' });
    }
});

// AI Analysis Endpoint
app.post('/api/ai-analysis', async (req, res) => {
    const { profile, weatherData, locations } = req.body;
    const apiKey = process.env.KIMI_API_KEY;
    const baseUrl = (process.env.KIMI_BASE_URL || 'https://api.moonshot.cn/v1').replace(/\/$/, '');
    const model = process.env.KIMI_MODEL || 'moonshot-v1-8k';

    if (!apiKey || apiKey.includes('your_kimi_api_key')) {
        return res.status(400).json({ error: '请先在 .env 文件中配置有效的 KIMI_API_KEY' });
    }

    try {
        const start = locations[0].name;
        const end = locations[locations.length - 1].name;
        const profileMap = { 'bike': '骑行', 'driving': '驾车', 'foot': '步行' };
        
        const weatherSummary = weatherData.map((d, i) => {
            let label = "路途中";
            if (i === 0) label = `起点 (${start})`;
            else if (i === weatherData.length - 1) label = `终点 (${end})`;
            else if (locations.length > 2 && i === Math.floor(weatherData.length / 2)) {
                label = `中途 (${locations[Math.floor(locations.length/2)].name})`;
            }

            const windDir = getDirName(d.windDirection);
            const roadHeading = getDirName(d.bearing || 0);
            const weather = d.weatherText || getWeatherText(d.weatherCode);

            return `${label}: 天气${weather}, 气温${d.temperature}度, 风速${d.windSpeed}km/h, 风向为${windDir}, 您正向${roadHeading}方前进`;
        }).join('; ');

        const prompt = `
            你是一位非常专业且暖心的旅行助理。
            用户计划[${profileMap[profile] || profile}]从[${start}]到[${end}]。
            
            以下是沿途分段位置的感官化数据：
            ${weatherSummary}

            请根据这些数据写一段200字以内的建议。
            **强制禁令（违规将导致输出失败）：**
            1. 禁止出现“第X段”、“点X”等数字化位置描述，请用“刚出发时”、“快到终点时”、“一路上”等描述。
            2. 禁止出现角度数值（如 249°、0°），请用“西南风”、“正北方”等方向词。
            3. 禁止出现天气代码数字。
            4. 禁止出现“航向”等技术名词，请用“向某方向前进”。

            重点分析：对比您的[前进方向]和[风向]，计算其对骑行体感的影响（顺风舒服，逆风吃力，侧风注意安全）。
            语气要像老码头的水手或贴心的当地向导。
        `;

        const response = await axios.post(`${baseUrl}/chat/completions`, {
            model: model,
            messages: [
                { role: "system", content: "你是一位贴心的旅行气象规划助手。" },
                { role: "user", content: prompt }
            ],
            temperature: 0.7
        }, {
            headers: { 'Authorization': `Bearer ${apiKey}` },
            timeout: 30000 
        });

        res.json({ analysis: response.data.choices[0].message.content });
    } catch (error) {
        console.error('AI Error:', error.response?.data || error.message);
        res.status(500).json({ error: 'AI 分析请求失败，请检查 API 配置或网络' });
    }
});

// --- 5. Production Support & Catch-all ---
if (isProduction) {
    const distPath = path.join(__dirname, '../dist');
    app.use(express.static(distPath));
    app.get(/.*/, (req, res) => {
        if (!req.path.startsWith('/api/')) {
            res.sendFile(path.join(distPath, 'index.html'));
        }
    });
}

// --- 6. Main Server Entry ---
async function startApp() {
    try {
        db = await initDb();
        console.log('✅ SQLite Database ready.');

        const server = app.listen(port, '0.0.0.0', () => {
            console.log(`🚀 Server running on http://0.0.0.0:${port}`);
        });

        // Prevention for early exit
        server.on('error', (e) => {
            if (e.code === 'EADDRINUSE') {
                console.error(`❌ Port ${port} is in use.`);
            } else {
                console.error('❌ Server Error:', e);
            }
            process.exit(1);
        });

    } catch (err) {
        console.error('❌ Startup failed:', err);
        process.exit(1);
    }
}

startApp();

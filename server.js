const express = require('express');
const { default: makeWASocket, useMultiFileAuthState } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());

// --- KONFIGURASI AUTENTIKASI ---
const authFolder = path.join(__dirname, 'auth_info');
if (!fs.existsSync(authFolder)) fs.mkdirSync(authFolder);

let sock = null;
let isReady = false;

// Database Token User
const tokenFile = 'users.json';
let users = [];
try {
    const data = fs.readFileSync(tokenFile);
    users = JSON.parse(data);
} catch (e) {
    users = [];
}

function saveUsers() {
    fs.writeFileSync(tokenFile, JSON.stringify(users));
}

async function startServer() {
    const { state, saveCreds } = await useMultiFileAuthState(authFolder);

    sock = makeWASocket({
        auth: state,
        printQRInTerminal: true 
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        
        if (connection === 'open') {
            console.log('✅ Connected! Siap menerima pesan.');
            isReady = true;
        } else if (connection === 'close') {
            const shouldReconnect = lastDisconnect.error?.output?.statusCode !== 401;
            if(shouldReconnect) startServer();
        }
    });
}

// --- API ROUTES ---

app.get('/status', (req, res) => {
    res.json({ status: 'online', connected: isReady });
});

app.post('/register', (req, res) => {
    const newToken = Math.random().toString(36).substring(2, 10);
    const newUser = { id: Date.now(), token: newToken, active: true };
    users.push(newUser);
    saveUsers();
    res.json({ message: 'User registered!', token: newToken });
});

app.post('/send-message', async (req, res) => {
    const { token, nomor, message, count } = req.body;
    
    const user = users.find(u => u.token === token && u.active);
    if (!user) return res.status(401).json({ error: 'Invalid Token' });
    if (!sock || !isReady) return res.status(503).json({ error: 'Bot Offline' });

    let cleanNumber = nomor.replace(/[^0-9]/g, '');
    if (!cleanNumber.startsWith('62')) cleanNumber = '62' + cleanNumber;

    try {
        // Kirim pesan sebanyak 'count' kali dengan jeda singkat agar aman
        for (let i = 0; i < (count || 1); i++) {
            await sock.sendMessage(cleanNumber + "@s.whatsapp.net", { text: message });
            await new Promise(resolve => setTimeout(resolve, 1000)); // Jeda 1 detik
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

startServer();
app.listen(3000, () => console.log('Server running on port 3000'));

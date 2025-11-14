/**
 * GTool Swarm - Main Controller v1.2
 * Implements staggered login to avoid server rate limits.
 */

const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const chalk = require('chalk');

// --- Load Configurations ---
const SETTINGS_PATH = path.join(__dirname, 'config', 'settings.json');
const BOTS_PATH = path.join(__dirname, 'config', 'bots.json');

const globalSettings = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
const botList = JSON.parse(fs.readFileSync(BOTS_PATH, 'utf8'));

// --- NEW: Stagger Configuration ---
// Delay between each bot start (in milliseconds)
// 30 seconds = 30 * 1000
const LOGIN_STAGGER_MS = 30000;

// --- Web Server & Socket.io ---
const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// --- Bot Process Management ---
const activeBots = new Map(); // Map<username, ChildProcess>
const botStats = new Map();   // Map<username, Object>

function startBot(botEntry) {
    // Merge Global Settings with Individual Bot Entry
    const fullConfig = {
        username: botEntry.username,
        proxy: botEntry.proxy || null, // Set null if undefined
        ...globalSettings.server,
        password: globalSettings.credentials.sharedPassword,
        settings: globalSettings.behavior
    };

    const proxyInfo = fullConfig.proxy ? `(Proxy: ${fullConfig.proxy})` : '(Proxy: None)';
    console.log(chalk.blue(`[Controller] Starting bot: ${fullConfig.username} ${proxyInfo}`));

    const child = fork(path.join(__dirname, 'bot.js'), [], {
        env: {
            BOT_CONFIG: JSON.stringify(fullConfig)
        }
    });

    activeBots.set(botEntry.username, child);

    botStats.set(botEntry.username, {
        username: botEntry.username,
        status: 'STARTING',
        proxy: fullConfig.proxy ? 'Yes' : 'No',
        world: 'unknown',
        health: 20,
        lastHeartbeat: Date.now()
    });

    child.on('message', (msg) => handleBotMessage(botEntry.username, msg));

    // Handle Crash/Exit
    child.on('exit', (code) => {
        console.log(chalk.red(`[Controller] Bot ${botEntry.username} exited (Code: ${code}). Restarting in 10s...`));
        activeBots.delete(botEntry.username);
        
        if(botStats.has(botEntry.username)) {
            botStats.get(botEntry.username).status = 'CRASHED';
            io.emit('bot_update', botStats.get(botEntry.username));
        }

        // A single bot restarting quickly is fine.
        // We only stagger the *initial* swarm launch.
        setTimeout(() => {
            startBot(botEntry);
        }, 10000);
    });
}

function handleBotMessage(username, msg) {
    const stats = botStats.get(username);
    if (!stats) return;

    switch (msg.type) {
        case 'log':
            console.log(chalk.gray(`[${username}] ${msg.data}`));
            io.emit('log', { botId: username, message: msg.data });
            break;
        case 'heartbeat':
            Object.assign(stats, msg.data);
            stats.lastHeartbeat = Date.now();
            io.emit('bot_update', stats);
            break;
    }
}

// --- NEW: Helper function for delay ---
function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// --- MODIFIED: Initialization Function ---
async function init() { // <-- Made async
    console.log(chalk.green('======================================='));
    console.log(chalk.green('   GTool Swarm - Lead Controller v1.2  '));
    console.log(chalk.green('      (Staggered Login ENABLED)        '));
    console.log(chalk.green('======================================='));

    server.listen(3000, () => {
        console.log(chalk.cyan('[Web] Dashboard running on http://localhost:3000'));
    });

    // --- NEW: Staggered Loop ---
    console.log(chalk.yellow(`[Controller] Starting bot swarm... (Delay: ${LOGIN_STAGGER_MS / 1000}s per bot)`));

    for (const botEntry of botList) {
        startBot(botEntry);
        console.log(chalk.gray(`[Controller] Waiting ${LOGIN_STAGGER_MS / 1000}s before starting next bot...`));
        await delay(LOGIN_STAGGER_MS);
    }

    console.log(chalk.green.bold('[Controller] All bots have been started.'));
}

// Start the async init function
init();
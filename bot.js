/**
 * GTool Swarm - Isolated Bot Agent v2.0 (Pre-Spawn Auth Fix)
 *
 * This version fixes the core deadlock.
 * 1. It hooks `bot.once('login')` to send the password immediately.
 * 2. It no longer waits for `spawn` to log in.
 * 3. `bot.on('spawn')` is now ONLY for post-login actions (NPC, AFK).
 */
const mineflayer = require('mineflayer');
const { pathfinder, Movements } = require('mineflayer-pathfinder');
const { SocksClient } = require('socks');
const dns = require('dns');
const config = JSON.parse(process.env.BOT_CONFIG);

// --- State Management ---
let bot;
// currentState:
// INIT -> Connecting
// LOGIN -> Sent password, waiting for spawn-in-lobby
// LOBBY -> Spawned in lobby, moving to NPC
// SMP_AFK -> In AFK world
// SMP_ACTIVE -> In RTP cycle
let currentState = "INIT"; 
let behaviorLoop = null;
let isBusy = false; 

// --- Utils ---
function log(message) {
    if (process.connected) process.send({ type: 'log', data: message });
    else console.log(`[${config.username}] ${message}`);
}

function sendHeartbeat() {
    if (!bot || !bot.entity) return;
    process.send({
        type: 'heartbeat',
        data: {
            status: currentState,
            world: bot.world?.gameMode || "unknown",
            pos: bot.entity?.position ? 
                `x:${Math.floor(bot.entity.position.x)} y:${Math.floor(bot.entity.position.y)} z:${Math.floor(bot.entity.position.z)}` 
                : "null",
            health: Math.floor(bot.health || 0)
        }
    });
}

// --- Behaviors ---
const behaviors = {
    login: require('./behaviors/sunucu_giris'),
    npc: require('./behaviors/npc_tikla'),
    afk: require('./behaviors/afk_modu'),
    rtp: require('./behaviors/rtp_dongusu')
};

// --- Proxy Bridge ---
function createProxyConnection(client) {
    if (!config.proxy) return; 

    const proxyRegex = /^(?:(.+):(.+)@)?(\[[a-fA-F0-9:]+\]|[^:]+):(\d+)$/;
    const match = config.proxy.match(proxyRegex);

    if (!match) {
        log(`ERROR: Invalid Proxy Format: ${config.proxy}`);
        return;
    }

    const [, user, pass, rawHost, rawPort] = match;
    const proxyHost = rawHost.replace(/^\[|\]$/g, ''); 
    const proxyPort = parseInt(rawPort);

    dns.lookup(config.host, (err, address) => {
        if (err) {
            log(`Local DNS Lookup Failed: ${err.message}`);
            return;
        }
        log(`Resolved ${config.host} to ${address}. Connecting via Proxy...`);
        SocksClient.createConnection({
            proxy: { host: proxyHost, port: proxyPort, type: 5, userId: user, password: pass },
            command: 'connect',
            destination: { host: address, port: config.port },
            timeout: 15000 
        }, (err, info) => {
            if (err) {
                log(`Proxy Bridge Failed.`);
                log(`Error Message: ${err.message || 'No message'}`);
                log(`Error Code: ${err.code || 'No code'}`);
                log(`Error Stack: ${err.stack || 'No stack'}`);
                return;
            }
            log("Proxy Bridge Established. Handshaking with Minecraft Server...");
            client.setSocket(info.socket);
            client.emit('connect');
        });
    });
}

// --- Main Logic ---
function createAgent() {
    log('Initializing Mineflayer Agent...');

    const botOptions = {
        host: config.host,
        port: config.port,
        username: config.username,
        version: config.version,
        auth: config.authType,
        hideErrors: false,
        connect: config.proxy ? createProxyConnection : undefined
    };

    bot = mineflayer.createBot(botOptions);
    bot.loadPlugin(pathfinder);
    
    // --- THIS IS THE NEW ARCHITECTURE ---
    // 1. We send the password *immediately* on 'login' (pre-spawn)
    bot.once('login', async () => {
        log("Login event fired. Sending password for pre-spawn auth...");
        currentState = "LOGIN"; // Set state to show we've sent password
        
        try {
            // Call the login behavior (which is just bot.chat)
            await behaviors.login(bot, log, config);
            log("Password sent. Waiting for server to spawn us in the lobby...");
        } catch (e) {
            log(`Error sending pre-spawn password: ${e.message}`);
        }
    });

    // 2. We use 'spawn' for *all post-login actions*
    bot.on('spawn', async () => {
        log("Spawn event fired.");
        // Wait just a tick for the world to be non-null
        setTimeout(() => checkEnvironmentAndAct(), 100); 
    });
    // ------------------------------------

    bot.on('kicked', (reason) => log(`Kicked: ${reason}`));
    bot.on('error', (err) => log(`Error: ${err.message}`));
    bot.on('end', () => {
        log('Disconnected. Exiting.');
        process.exit(0);
    });
}

// --- State Machine ---
async function checkEnvironmentAndAct() {
    if (isBusy) {
        log("Bot is already busy. Skipping new spawn trigger.");
        return; 
    }
    isBusy = true;

    if (!bot || !bot.entity) {
        isBusy = false; 
        return;
    }

    try {
        // NOTE: We will *never* be in the "INIT" state here,
        // because 'login' event fires first and sets state to "LOGIN".

        if (currentState === "LOGIN") {
            // This is our first spawn (in the lobby)
            const pos = bot.entity.position;
            const npcConf = config.settings.npc;
            const distToNPC = pos.distanceTo(new (require('vec3').Vec3)(npcConf.x, npcConf.y, npcConf.z));
            
            if (distToNPC < 50) {
                log("State: LOGIN (Spawned in Lobby). Running NPC behavior.");
                currentState = "LOBBY";
                await behaviors.npc(bot, log, config);
            } else {
                log("State: LOGIN (Spawned, but not in lobby?). Waiting...");
            }

        } else if (currentState === "LOBBY" || currentState === "SMP_ACTIVE" || currentState === "SMP_AFK") {
            // This is a respawn (e.g., after RTP or death) or the spawn *after* clicking NPC.
            const now = new Date();
            const hours = now.getHours();
            const isActiveTime = (hours >= 20 && hours < 22); 

            if (isActiveTime) {
                if (currentState !== "SMP_ACTIVE") {
                    log("State: Switching to ACTIVE (RTP) mode.");
                    if (behaviorLoop) clearInterval(behaviorLoop);
                    currentState = "SMP_ACTIVE";
                    behaviors.rtp(bot, log, config); 
                }
            } else {
                if (currentState !== "SMP_AFK") {
                    log("State: Switching to AFK mode.");
                    if (behaviorLoop) clearInterval(behaviorLoop);
                    currentState = "SMP_AFK";
                    behaviors.afk(bot, log, config);
                }
            }
        }
    } catch (e) {
        log(`Error in state machine: ${e.message}`);
    }

    isBusy = false;
}

// Start the agent
createAgent();
const { goals } = require('mineflayer-pathfinder');

module.exports = async (bot, log, config) => {
    log("Executing NPC Interaction Behavior...");

    const npcConf = config.settings.npc;
    
    // 1. Setup Pathfinder
    const defaultMove = new (require('mineflayer-pathfinder').Movements)(bot);
    defaultMove.allowSprinting = false; // More precision
    defaultMove.canDig = false; // Don't break lobby
    bot.pathfinder.setMovements(defaultMove);

    // 2. Move to NPC
    log(`Moving to NPC at ${npcConf.x}, ${npcConf.y}, ${npcConf.z}`);
    const goal = new goals.GoalNear(npcConf.x, npcConf.y, npcConf.z, 2); // Get within 2 blocks
    
    try {
        await bot.pathfinder.goto(goal);
        log("Arrived at NPC location.");
    } catch (e) {
        log(`Pathfinding error: ${e.message}`);
        // If we fail to move, we might already be there or stuck. 
        // We try to find the entity anyway.
    }

    // 3. Find the Entity
    // We look for a player entity nearby
    const target = bot.nearestEntity(entity => {
        // Filter for 'player' type (NPCs usually look like players)
        // and strictly close distance
        return entity.type === 'player' && entity.position.distanceTo(bot.entity.position) < 5;
    });

    if (target) {
        log(`Found NPC: ${target.username || 'Unknown'}. Clicking...`);
        await bot.lookAt(target.position.offset(0, target.height, 0));
        bot.activateEntity(target); // Left click / Interact
        log("Clicked NPC. Waiting for world switch...");
    } else {
        log("ERROR: Could not find NPC entity at location!");
    }
};
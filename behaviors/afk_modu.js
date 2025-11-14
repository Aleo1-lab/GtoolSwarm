module.exports = (bot, log, config) => {
    log("Entering AFK Mode...");

    // Initial move to AFK world
    bot.chat("/afkgit");
    
    // Logic: Ensure we stay in AFK mode. 
    // We can use an interval to periodically check if we are still in an AFK world
    // or blindly execute /afkgit every minute to ensure farming.
    
    const interval = setInterval(() => {
        // Optional: Check world name if server supports it
        // if (!config.settings.afkWorlds.includes(bot.game.dimension)) ...

        log("Maintaing AFK status...");
        bot.chat("/afkgit"); 
        
        // Anti-AFK-kick mechanism (small movements)
        bot.look(Math.random() * 3, 0); 

    }, 60000); // Every 60 seconds

    // Attach to bot object so we can clear it later if state changes
    bot.afkInterval = interval;
};
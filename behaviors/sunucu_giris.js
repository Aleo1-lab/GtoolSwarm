module.exports = async (bot, log, config) => {
    log("Executing Login Behavior...");
    
    // --- THIS IS THE FIX ---
    // Wait only 1 tick instead of 10
    await bot.waitForTicks(1);
    // ---------------------
    
    // Execute login command
    const pass = config.password;
    bot.chat(`/gir ${pass}`);
    log("Sent password.");
};
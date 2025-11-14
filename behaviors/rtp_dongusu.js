module.exports = (bot, log, config) => {
    log("Entering Active Exploration (RTP) Mode...");

    const rtpInterval = config.settings.cycle.rtpIntervalSeconds * 1000;

    // Execute immediately
    bot.chat("/rtpanadünya");

    const interval = setInterval(() => {
        log("Executing periodic RTP...");
        bot.chat("/rtpanadünya");
        
        // Optional: Wander around a bit after RTP to load chunks?
        // setTimeout(() => bot.setControlState('forward', true), 1000);
        // setTimeout(() => bot.setControlState('forward', false), 5000);

    }, rtpInterval);

    bot.rtpInterval = interval;
};
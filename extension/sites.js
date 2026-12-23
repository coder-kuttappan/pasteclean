// The only sites PasteClean pastes in, and the destination each one is.
(function () {
    const SITES = [
        { host: 'mail.google.com', destination: 'gmail' },
        { host: 'outlook.office.com', destination: 'outlook' },
        { host: 'outlook.office365.com', destination: 'outlook' },
        { host: 'outlook.live.com', destination: 'outlook' },
        { host: 'outlook.cloud.microsoft', destination: 'outlook' },
    ];
    function destinationFor(url) {
        try {
            const u = new URL(url);
            if (u.protocol !== 'https:') return null;
            return SITES.find(s => s.host === u.hostname)?.destination || null;
        } catch { return null; }
    }
    globalThis.PasteCleanSites = { SITES, PATTERNS: SITES.map(s => `https://${s.host}/*`), destinationFor };
})();

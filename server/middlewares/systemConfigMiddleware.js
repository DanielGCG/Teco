const { SystemConfig } = require('../models');
const { isSafeUrl } = require('../utils/sanitize');

// Cache em memória pré-processado (evita queries e JSON.parse a cada requisição)
let cachedSnapshot = null;
let lastFetch = 0;
const CACHE_TTL = 60000;

const PUBLIC_KEYS = [
    'marquee',
    'navbar_banners',
    'global_bg_color',
    'global_bg_repeat',
    'global_bg_image'
];

function sanitizeBanner(b) {
    if (!b || typeof b.imageUrl !== 'string' || !isSafeUrl(b.imageUrl.trim())) return null;
    const rawLink = typeof b.linkUrl === 'string' ? b.linkUrl.trim() : '';
    const linkUrl = isSafeUrl(rawLink) ? rawLink : '';
    return { imageUrl: b.imageUrl.trim(), linkUrl };
}

function buildSnapshot(configsArray) {
    const all = {};
    for (const config of configsArray) all[config.key] = config.value;

    const publicConfigs = {};
    for (const key of PUBLIC_KEYS) {
        if (all[key] !== undefined) publicConfigs[key] = all[key];
    }

    let navbarBanners = { left: null, right: null };
    if (publicConfigs.navbar_banners) {
        try {
            const parsed = JSON.parse(publicConfigs.navbar_banners);
            if (parsed && typeof parsed === 'object') {
                navbarBanners = {
                    left: sanitizeBanner(parsed.left),
                    right: sanitizeBanner(parsed.right)
                };
            }
        } catch {}
    }

    return {
        all,
        publicConfigs,
        marqueeText: publicConfigs.marquee || 'Bem-vindo ao Teco!',
        navbarBanners
    };
}

const systemConfigMiddleware = async (req, res, next) => {
    try {
        const now = Date.now();
        if (!cachedSnapshot || (now - lastFetch >= CACHE_TTL)) {
            const configsArray = await SystemConfig.findAll();
            cachedSnapshot = buildSnapshot(configsArray);
            lastFetch = now;
        }

        req.systemConfig = cachedSnapshot.all;
        res.locals.systemConfig = cachedSnapshot.publicConfigs;
        res.locals.globalConfig = cachedSnapshot.publicConfigs;
        res.locals.marqueeText = cachedSnapshot.marqueeText;
        res.locals.navbarBanners = cachedSnapshot.navbarBanners;
    } catch (err) {
        console.error('Erro no systemConfigMiddleware:', err);
        req.systemConfig = {};
        res.locals.systemConfig = {};
        res.locals.globalConfig = {};
        res.locals.marqueeText = 'Bem-vindo ao Teco!';
        res.locals.navbarBanners = { left: null, right: null };
    }

    next();
};

systemConfigMiddleware.clearCache = () => {
    lastFetch = 0;
};

module.exports = systemConfigMiddleware;

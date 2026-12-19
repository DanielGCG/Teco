/**
 * Utilitários de sanitização para XSS prevention
 * Remove caracteres perigosos de strings de usuários
 */

function sanitizeString(text) {
    if (typeof text !== 'string') return '';
    
    // Remove caracteres HTML/JS perigosos
    return text
        .replace(/[<>]/g, '') // Remove < e >
        .replace(/javascript:/gi, '') // Remove javascript: protocol
        .replace(/on\w+\s*=/gi, ''); // Remove event handlers (onclick=, etc)
}

function sanitizeObject(obj) {
    if (typeof obj === 'string') {
        return sanitizeString(obj);
    }
    
    if (Array.isArray(obj)) {
        return obj.map(item => sanitizeObject(item));
    }
    
    if (obj !== null && typeof obj === 'object') {
        const sanitized = {};
        for (const key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) {
                sanitized[key] = sanitizeObject(obj[key]);
            }
        }
        return sanitized;
    }
    
    return obj;
}

function sanitizeFilename(filename) {
    if (!filename) return `file_${Date.now()}`;
    const normalized = filename.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); 
    const sanitized = normalized.replace(/[^a-zA-Z0-9-_ .]/g, '').replace(/\s+/g, '_'); 
    return sanitized || `file_${Date.now()}`;
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function isHttpUrl(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url) && !/['")]/.test(url);
}

function isSafeUrl(url) {
    return typeof url === 'string' && !/['")]/.test(url) && (/^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url));
}

function sanitizeImageUrl(url) {
    if (typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (!trimmed || trimmed.length > 255) return null;
    return isSafeUrl(trimmed) ? trimmed : null;
}

function isHexColor(val) {
    return typeof val === 'string' && HEX_COLOR_RE.test(val.trim());
}

module.exports = {
    sanitizeObject,
    sanitizeFilename,
    isHttpUrl,
    isSafeUrl,
    sanitizeImageUrl,
    isHexColor
};

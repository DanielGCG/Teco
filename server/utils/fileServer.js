const crypto = require('crypto');

const SERVER_URL = process.env.SERVIDORDEARQUIVOS_URL;
const API_KEY = process.env.SERVIDORDEARQUIVOS_KEY;

function isFileServerUrl(fileUrl, prefix = '') {
    if (!SERVER_URL || !fileUrl || typeof fileUrl !== 'string') return false;
    try {
        const urlObj = new URL(fileUrl);
        if (urlObj.origin !== new URL(SERVER_URL).origin) return false;
        const decodedPath = decodeURIComponent(urlObj.pathname);
        if (decodedPath.includes('..') || decodedPath.includes('\\')) return false;
        const expectedPrefix = `/files/${prefix.replace(/^\/+/, '')}`;
        return decodedPath.startsWith(expectedPrefix);
    } catch {
        return false;
    }
}

function getPublicUrl() {
    return (SERVER_URL || '').replace(/\/+$/, '');
}

/**
 * Emite um ticket de upload direto (navegador -> servidor de arquivos).
 * O chamador deve ter autenticado o usuário e validado permissão/tipo/tamanho antes.
 * Formato espelhado em servidor-de-arquivos/src/auth.js
 */
function createUploadTicket({ folder, filename, maxBytes, size, mimePrefixes = [], ttlMs = 10 * 60 * 1000 }) {
    if (!SERVER_URL || !API_KEY) {
        throw new Error('Configuração do servidor de arquivos ausente no .env');
    }
    const publicUrl = getPublicUrl();
    const payload = {
        f: folder || '',
        n: filename,
        m: maxBytes,
        s: Number.isFinite(Number(size)) ? Number(size) : undefined,
        t: mimePrefixes,
        e: Date.now() + ttlMs,
        j: crypto.randomBytes(12).toString('hex')
    };
    const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', API_KEY + ':upload-ticket').update(b64).digest('base64url');
    const ticket = `${b64}.${sig}`;
    return {
        ticket,
        uploadUrl: `${publicUrl}/upload-direct?ticket=${encodeURIComponent(ticket)}`,
        expiresAt: payload.e
    };
}

module.exports = {
    createUploadTicket,
    getPublicUrl,
    isFileServerUrl
};

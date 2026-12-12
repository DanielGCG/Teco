// ==================== Importações e Configurações Iniciais ====================
require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

// ==================== Middlewares e Plugins ====================
const expressLayout = require('express-ejs-layouts');
const cookieParser = require("cookie-parser");
const { authMiddleware } = require('./server/middlewares/authMiddleware');
const sanitizeMiddleware = require('./server/middlewares/sanitizeMiddleware');

// ==================== Modelos e Utilitários ====================
const { startCronJobs } = require('./server/utils/cronJobs');

// ==================== Inicialização do Servidor ====================
const servidor = express();
servidor.disable('x-powered-by');
servidor.set('trust proxy', 1);
const httpServer = http.createServer(servidor);
const porta = process.env.PORT;

// Configuração do Socket.IO (restringe origem ao domínio configurado ou mesma origem)
const io = new Server(httpServer, {
    cors: {
        origin: process.env.APP_URL || false,
        credentials: true
    }
});
servidor.set('io', io); // Disponibiliza io para as rotas do express

// ==================== Configurações do Express ====================
// Headers de segurança básicos
servidor.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
});

// Rate limiter leve em memória com teto fixo
const rateBuckets = new Map();
const MAX_RATE_BUCKETS = 5000;
const getClientIp = (req) => {
    const cfIp = req.headers['cf-connecting-ip'];
    return (typeof cfIp === 'string' && cfIp.trim()) ? cfIp.trim() : req.ip;
};

function pruneRateBuckets(now) {
    for (const [k, v] of rateBuckets) {
        if (now > v.resetAt) rateBuckets.delete(k);
    }
}

function rateLimit(bucketName, maxRequests, windowMs) {
    return (req, res, next) => {
        const key = `${getClientIp(req)}:${bucketName}`;
        const now = Date.now();
        let bucket = rateBuckets.get(key);
        if (!bucket || now > bucket.resetAt) {
            if (!bucket && rateBuckets.size >= MAX_RATE_BUCKETS) {
                pruneRateBuckets(now);
                if (rateBuckets.size >= MAX_RATE_BUCKETS) {
                    rateBuckets.delete(rateBuckets.keys().next().value);
                }
            }
            bucket = { count: 0, resetAt: now + windowMs };
            rateBuckets.set(key, bucket);
        }
        if (++bucket.count > maxRequests) {
            res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000));
            return res.status(429).json({ message: 'Muitas tentativas. Tente novamente mais tarde.' });
        }
        next();
    };
}
setInterval(() => pruneRateBuckets(Date.now()), 15 * 60 * 1000).unref();

// Middlewares de parse e segurança
servidor.use(cookieParser());
servidor.use(express.urlencoded({ extended: true, limit: '2mb' }));
servidor.use(express.json({ limit: '2mb' }));
servidor.use(sanitizeMiddleware);

// Rate limiting: rotas sensíveis de auth/conta + limite global das APIs
const MIN = 60 * 1000;
servidor.use('/api/users/login', rateLimit('login', 20, 15 * MIN));
servidor.use('/api/users/register', rateLimit('register', 10, 60 * MIN));
servidor.use('/api/users/validate-session', rateLimit('validate-session', 60, 5 * MIN));
servidor.use('/api/users/me/password', rateLimit('password', 10, 15 * MIN));
servidor.use('/api/users/delete-account', rateLimit('delete-account', 5, 15 * MIN));
servidor.use('/api/users/update-email', rateLimit('update-email', 5, 60 * MIN));
servidor.use('/api/users/resend-verification', rateLimit('resend-email', 5, 60 * MIN));
servidor.use('/api/users/verify-email', rateLimit('verify-email', 20, 15 * MIN));
servidor.use('/api', rateLimit('api-global', 240, 1 * MIN));

// Motor de Template e Arquivos Estáticos
servidor.use(expressLayout);
servidor.set('layout', './layouts/main');
servidor.set('view engine', 'ejs');
servidor.set('views', path.join(__dirname, 'views'));
servidor.use(express.static(path.join(__dirname, 'public')));
servidor.use('/vendor/bootstrap', express.static(path.join(__dirname, 'node_modules/bootstrap/dist')));
servidor.use('/vendor/bootstrap-icons', express.static(path.join(__dirname, 'node_modules/bootstrap-icons/font')));

// Middlewares Customizados Globais
const systemConfigMiddleware = require('./server/middlewares/systemConfigMiddleware');
servidor.use(systemConfigMiddleware);

// ==================== Rotas (Express e Socket.IO) ====================
// APIs (incluindo /api/push)
servidor.use('/api', require('./server/api'));

// Rotas de Páginas
servidor.use('/', authMiddleware(20), require('./server/routes'));

// Eventos do Socket.IO
require('./server/routes/socket')(io);

// Fallback (404)
servidor.use((req, res) => {
    res.status(404).render('utils/404', {
        layout: 'layouts/empty',
        locals: {
            title: '404',
            description: 'Página não encontrada',
            version: process.env.VERSION
        }
    });
});

// ==================== Inicialização de Serviços ====================
// Rotinas Agendadas
startCronJobs(io);

// Inicia o Servidor HTTP
httpServer.listen(porta, () => {
    console.log(`Servidor rodando na porta: ${porta}`);
});
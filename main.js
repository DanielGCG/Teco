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

// Rate limiter leve em memória para endpoints públicos sensíveis de autenticação
const authRateBuckets = new Map();
function authRateLimit(maxRequests = 20, windowMs = 15 * 60 * 1000) {
    return (req, res, next) => {
        const key = `${req.ip}:${req.path}`;
        const now = Date.now();
        let bucket = authRateBuckets.get(key);
        if (!bucket || now > bucket.resetAt) {
            bucket = { count: 0, resetAt: now + windowMs };
            authRateBuckets.set(key, bucket);
        }
        bucket.count++;
        if (bucket.count > maxRequests) {
            return res.status(429).json({ message: 'Muitas tentativas. Tente novamente mais tarde.' });
        }
        next();
    };
}
setInterval(() => {
    const now = Date.now();
    for (const [k, v] of authRateBuckets.entries()) {
        if (now > v.resetAt) authRateBuckets.delete(k);
    }
}, 15 * 60 * 1000).unref();

// Middlewares de parse e segurança
servidor.use(cookieParser());
servidor.use(express.urlencoded({ extended: true, limit: '2mb' }));
servidor.use(express.json({ limit: '2mb' }));
servidor.use(sanitizeMiddleware);

// Rate limiting nas rotas de autenticação
servidor.use('/api/users/login', authRateLimit(20, 15 * 60 * 1000));
servidor.use('/api/users/register', authRateLimit(10, 60 * 60 * 1000));
servidor.use('/api/users/validate-session', authRateLimit(60, 5 * 60 * 1000));

// Motor de Template e Arquivos Estáticos
servidor.use(expressLayout);
servidor.set('layout', './layouts/main');
servidor.set('view engine', 'ejs');
servidor.set('views', path.join(__dirname, 'views'));
servidor.use(express.static(path.join(__dirname, 'public')));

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
const { User, UserSession, Notification } = require('../models');
const { Op } = require('sequelize');

// ==================== Socket.IO Event Handlers ====================

// Mantém Set de usuários online (userId -> Set de socketIds)
const onlineUsers = new Map();
// Rastreia última atividade de cada usuário (userId -> timestamp)
const userLastActivity = new Map();
// Rastreia publicid e último status emitido em memória (evita queries periódicas)
const userPublicIds = new Map();
const userEmittedStatus = new Map();
// Rastreia última emissão de status para evitar spam (userId -> timestamp)
const lastStatusEmission = new Map();
// Rastreia timeouts de desconexão pendentes (userId -> timeoutId)
const disconnectionTimeouts = new Map();

// Função para obter status do usuário baseado em atividade
function getUserStatus(userId) {
    if (!onlineUsers.has(userId) || onlineUsers.get(userId).size === 0) return 'offline';
    const lastActivity = userLastActivity.get(userId);
    if (!lastActivity) return 'online';
    const inactiveMinutes = (Date.now() - lastActivity) / (1000 * 60);
    return inactiveMinutes >= 5 ? 'ausente' : 'online';
}

function isUserOnline(userId) {
    return onlineUsers.has(userId) && onlineUsers.get(userId).size > 0;
}

function updateUserActivity(userId) {
    userLastActivity.set(userId, Date.now());
}

async function emitStatusChange(io, userId, publicid, status) {
    const now = Date.now();
    const lastEmission = lastStatusEmission.get(userId) || 0;
    if (!publicid) {
        const user = await User.findByPk(userId, { attributes: ['publicid'] });
        if (user) publicid = user.publicid;
    }
    if (!publicid) return false;
    if (status === 'offline' || (now - lastEmission) > 10000) {
        io.emit('userStatusChanged', { userId: publicid, status });
        lastStatusEmission.set(userId, now);
        return true;
    }
    return false;
}

const setupSockets = (io) => {
    // Timer para verificar mudanças de status por inatividade (sem queries no banco)
    setInterval(() => {
        const now = Date.now();
        for (const [userId, sockets] of onlineUsers.entries()) {
            if (sockets.size === 0) continue;
            const lastActivity = userLastActivity.get(userId);
            if (!lastActivity) continue;
            const newStatus = (now - lastActivity) / 60000 >= 5 ? 'ausente' : 'online';
            if (userEmittedStatus.get(userId) !== newStatus) {
                userEmittedStatus.set(userId, newStatus);
                emitStatusChange(io, userId, userPublicIds.get(userId), newStatus);
            }
        }
    }, 60000);

    io.on('connection', (socket) => {
        async function authenticateSocket() {
            if (socket.userId && socket.publicid) {
                return { userId: socket.userId, publicid: socket.publicid };
            }
            const cookies = socket.handshake.headers.cookie;
            if (!cookies) return null;
            const sessionCookie = cookies.split(';').find(c => c.trim().startsWith('session='));
            if (!sessionCookie) return null;
            const cookieValue = sessionCookie.split('=')[1];
            try {
                const session = await UserSession.findOne({
                    where: { cookie: cookieValue, expiresat: { [Op.gt]: new Date() } },
                    include: [{ model: User, attributes: ['id', 'publicid'] }]
                });
                if (session?.User) {
                    socket.userId = session.User.id;
                    socket.publicid = session.User.publicid;
                    return { userId: socket.userId, publicid: socket.publicid };
                }
                return null;
            } catch (err) { return null; }
        }

        socket.on('joinUserRoom', async () => {
            try {
                const auth = await authenticateSocket();
                if (!auth) return;
                const { userId, publicid } = auth;
                await User.update({ lastaccess: new Date() }, { where: { id: userId } });
                socket.join(`user_${userId}`);

                if (disconnectionTimeouts.has(userId)) {
                    clearTimeout(disconnectionTimeouts.get(userId));
                    disconnectionTimeouts.delete(userId);
                }

                const wasOnline = onlineUsers.has(userId) && onlineUsers.get(userId).size > 0;
                if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
                onlineUsers.get(userId).add(socket.id);
                userPublicIds.set(userId, publicid);
                updateUserActivity(userId);
                socket.userId = userId;
                socket.publicid = publicid;

                if (!wasOnline || userEmittedStatus.get(userId) !== 'online') {
                    userEmittedStatus.set(userId, 'online');
                    emitStatusChange(io, userId, publicid, 'online');
                }
            } catch (err) {}
        });

        socket.on('requestUserStatus', async ({ userIds } = {}) => {
            try {
                const auth = await authenticateSocket();
                if (!auth) return;
                if (!Array.isArray(userIds)) return;
                const limitedIds = userIds.slice(0, 50);
                const users = await User.findAll({
                    where: { publicid: { [Op.in]: limitedIds } },
                    attributes: ['id', 'publicid']
                });
                const statusMap = {};
                for (const user of users) {
                    statusMap[user.publicid] = getUserStatus(user.id);
                }
                socket.emit('userStatusResponse', statusMap);
            } catch (err) {}
        });

        socket.on('getNotificationsCount', async () => {
            try {
                const auth = await authenticateSocket();
                if (!auth) return;
                const count = await Notification.count({ where: { targetUserId: auth.userId, readat: null } });
                socket.emit('notificationsCount', { count });
            } catch (err) {}
        });

        socket.on('disconnect', () => {
            if (socket.userId) {
                const uid = socket.userId;
                const sockets = onlineUsers.get(uid);
                if (sockets) {
                    sockets.delete(socket.id);
                    if (sockets.size === 0) {
                        const tid = setTimeout(async () => {
                            if (!onlineUsers.has(uid) || onlineUsers.get(uid).size === 0) {
                                onlineUsers.delete(uid);
                                userLastActivity.delete(uid);
                                userEmittedStatus.delete(uid);
                                userPublicIds.delete(uid);
                                try {
                                    await User.update({ lastaccess: new Date() }, { where: { id: uid } });
                                    if (socket.publicid) io.emit('userStatusChanged', { userId: socket.publicid, status: 'offline' });
                                } catch (e) {}
                            }
                        }, 5000);
                        disconnectionTimeouts.set(uid, tid);
                    }
                }
            }
        });
    });
};

setupSockets.isUserOnline = isUserOnline;
setupSockets.getUserStatus = getUserStatus;

module.exports = setupSockets;

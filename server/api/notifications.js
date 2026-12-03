const express = require("express");
const NotificationsRouter = express.Router();
const { Notification, User, PushSubscription } = require("../models");
const { Op } = require("sequelize");
const { isPushConfigured, sendPushToSubscriptions } = require("../utils/webpush");

// GET /notifications - Listar notificações do usuário
NotificationsRouter.get('/', async (req, res) => {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const offset = (page - 1) * limit;
    const unreadOnly = req.query.unread === 'true';

    try {
        let whereClause = { targetUserId: req.user.id };
        
        if (unreadOnly) {
            whereClause.readat = null;
        }

        // Busca notificações
        const { count, rows: notifications } = await Notification.findAndCountAll({
            where: whereClause,
            order: [
                [Notification.sequelize.literal('readat IS NULL'), 'DESC'],
                ['createdat', 'DESC']
            ],
            limit: unreadOnly ? limit : undefined,
            offset: unreadOnly ? offset : undefined
        });

        // Se não for apenas não lidas, aplicar lógica especial
        let finalNotifications = notifications;
        if (!unreadOnly) {
            // Pega todas não lidas
            const unreadNotifs = await Notification.findAll({
                where: {
                    targetUserId: req.user.id,
                    readat: null
                },
                order: [['createdat', 'DESC']]
            });

            // Pega até 5 lidas mais recentes
            const readNotifs = await Notification.findAll({
                where: {
                    targetUserId: req.user.id,
                    readat: { [Op.ne]: null }
                },
                order: [['createdat', 'DESC']],
                limit: 5
            });

            // Combina e limita
            finalNotifications = [...unreadNotifs, ...readNotifs].slice(0, limit);
        }

        res.json({
            success: true,
            notifications: finalNotifications,
            total: count,
            page,
            limit
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao buscar notificações" });
    }
});

// GET /notifications/count - Contagem de notificações não lidas
NotificationsRouter.get('/count', async (req, res) => {
    try {
        const count = await Notification.count({
            where: {
                targetUserId: req.user.id,
                readat: null
            }
        });

        res.json({ success: true, count });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao buscar contagem" });
    }
});

// PUT /notifications/:publicid/read - Marcar notificação como lida
NotificationsRouter.put('/:publicid/read', async (req, res) => {
    const { publicid } = req.params;

    try {
        const notification = await Notification.findOne({
            where: {
                publicid: publicid,
                targetUserId: req.user.id
            }
        });

        if (!notification) {
            return res.status(404).json({ message: "Notificação não encontrada" });
        }

        await notification.update({ readat: new Date() });

        if (isPushConfigured) {
            await clearPushNotifications(req.user.id);
        }

        res.json({ success: true, message: "Notificação marcada como lida" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao marcar notificação" });
    }
});

// PUT /notifications/read-all - Marcar todas como lidas
NotificationsRouter.put('/read-all', async (req, res) => {
    try {
        await Notification.update(
            { readat: new Date() },
            {
                where: {
                    targetUserId: req.user.id,
                    readat: null
                }
            }
        );

        if (isPushConfigured) {
            await clearPushNotifications(req.user.id);
        }

        res.json({ success: true, message: "Todas as notificações foram marcadas como lidas" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao marcar notificações" });
    }
});

// DELETE /notifications/:publicid - Deletar notificação
NotificationsRouter.delete('/:publicid', async (req, res) => {
    const { publicid } = req.params;

    try {
        const result = await Notification.destroy({
            where: {
                publicid: publicid,
                targetUserId: req.user.id
            }
        });

        if (result === 0) {
            return res.status(404).json({ success: false, message: "Notificação não encontrada" });
        }

        res.json({ success: true, message: "Notificação deletada" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao deletar notificação" });
    }
});

// ==================== Função helper para criar notificações ====================
async function createNotification({ userId, type, title, body, link = null, io = null, socketType = null, image = null }) {
    try {
        const notification = await Notification.create({
            targetUserId: userId,
            type,
            title,
            body,
            link
        });

        const finalSocketType = socketType || type;
        let isOnline = false;

        // 1. Emite via Socket (Tempo real)
        if (io) {
            const sockets = await io.in(`user_${userId}`).fetchSockets();
            if (sockets.length > 0) {
                isOnline = true;
                io.to(`user_${userId}`).emit('newNotification', { type: finalSocketType });
            }
        }

        // 2. Emite via Web Push apenas se offline (para não enviar push inútil)
        if (isPushConfigured && !isOnline) {
            const user = await User.findByPk(userId, {
                include: [{ model: PushSubscription, as: 'pushSubscriptions' }]
            });
            await sendPushToSubscriptions(user?.pushSubscriptions, {
                title,
                body,
                icon: '/images/Teco.webp',
                image: image || null,
                url: link || '/'
            });
        }

        return notification.id;
    } catch (err) {
        console.error('[createNotification] Erro:', err);
        return null;
    }
}

// ==================== Função helper para limpar pushes antigos ====================
async function clearPushNotifications(userId) {
    try {
        const user = await User.findByPk(userId, {
            include: [{ model: PushSubscription, as: 'pushSubscriptions' }]
        });
        await sendPushToSubscriptions(user?.pushSubscriptions, { action: 'clear_all' });
    } catch (err) {
        console.error('[clearPushNotifications] Erro:', err);
    }
}

// Exporta o router e a função helper
module.exports = NotificationsRouter;
module.exports.createNotification = createNotification;
module.exports.clearPushNotifications = clearPushNotifications;

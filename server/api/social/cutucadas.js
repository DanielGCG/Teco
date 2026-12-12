const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { User, Cutucada, Notification, PushSubscription, sequelize } = require('../../models');
const { sendPushToSubscriptions } = require('../../utils/webpush');

// Exige que o navegador atual tenha uma assinatura push ativa registrada para o usuário
const requirePushEnabled = async (req, res, next) => {
    const endpoint = typeof req.body?.pushEndpoint === 'string' ? req.body.pushEndpoint.trim() : '';
    if (!endpoint) {
        return res.status(403).json({
            success: false,
            code: 'PUSH_REQUIRED',
            error: 'Ative as notificações push neste navegador para poder cutucar outras pessoas.'
        });
    }
    try {
        const sub = await PushSubscription.findOne({ attributes: ['id'], where: { userId: req.user.id, endpoint } });
        if (!sub) {
            return res.status(403).json({
                success: false,
                code: 'PUSH_REQUIRED',
                error: 'Ative as notificações push neste navegador para poder cutucar outras pessoas.'
            });
        }
        next();
    } catch (err) {
        console.error('[Cutucar API] Erro ao verificar push:', err);
        res.status(500).json({ success: false, error: 'Erro ao verificar notificações push.' });
    }
};

// POST /api/cutucadas/poke
router.post('/poke', requirePushEnabled, async (req, res) => {
    try {
        const { targetUserId } = req.body;
        const message = typeof req.body.message === 'string' ? req.body.message.trim().slice(0, 200) : null;
        const senderId = req.user.id;

        if (!targetUserId) {
            return res.status(400).json({ success: false, error: 'Usuário alvo não especificado.' });
        }

        // Busca e atualiza o saldo de cutucadas de forma atômica (evita race condition)
        const txResult = await sequelize.transaction(async (t) => {
            const currentUser = await User.findByPk(senderId, { lock: t.LOCK.UPDATE, transaction: t });
            if (!currentUser) return { status: 404, error: 'Usuário logado não encontrado.' };

            const status = currentUser.getCutucadasStatus();
            let cutucadasRestantes = status.remainingNormalCutucadas;

            if (cutucadasRestantes === 20 && currentUser.cutucadasRestantes !== 20) {
                currentUser.lastCutucadaReset = new Date();
                currentUser.cutucadasRestantes = 20;
            }

            if (cutucadasRestantes <= 0) {
                return { status: 429, error: 'Você atingiu o limite de 20 cutucadas por hora.' };
            }

            currentUser.cutucadasRestantes = cutucadasRestantes - 1;
            await currentUser.save({ transaction: t });
            return { status: 200, remaining: currentUser.cutucadasRestantes };
        });

        if (txResult.status !== 200) {
            return res.status(txResult.status).json({ success: false, error: txResult.error });
        }
        const remainingAfterPoke = txResult.remaining;

        const targetUser = await User.findOne({
            where: { publicid: targetUserId },
            include: [{ model: PushSubscription, as: 'pushSubscriptions' }]
        });

        if (!targetUser) {
            return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
        }

        // Cria a cutucada no DB
        await Cutucada.create({
            senderUserId: senderId,
            targetUserId: targetUser.id,
            message: message || null,
            isGlobal: false
        });

        const title = `Alguém te cutucou!`;
        const body = message || '';
        const link = `/cutucar`;

        // Cria a notificação
        await Notification.create({
            targetUserId: targetUser.id,
            type: 'cutucado',
            title,
            body,
            link
        });

        // Dispara Socket e Push
        const io = req.app.get('io');
        if (io) {
            io.to(`user_${targetUser.id}`).emit('newNotification', { type: 'cutucado' });
        }

        await sendPushToSubscriptions(targetUser.pushSubscriptions, { title, body, icon: '/images/Teco.webp', url: link });

        res.json({ success: true, message: 'Cutucada enviada com sucesso!', remaining: remainingAfterPoke });
    } catch (err) {
        console.error('[Cutucar API]', err);
        res.status(500).json({ success: false, error: 'Erro ao enviar cutucada.' });
    }
});

// POST /api/cutucadas/poke-all
router.post('/poke-all', requirePushEnabled, async (req, res) => {
    try {
        const message = typeof req.body.message === 'string' ? req.body.message.trim().slice(0, 200) : null;
        const senderId = req.user.id;

        // Verificação e atualização atômica para evitar spam concorrente de cutucada geral
        const txResult = await sequelize.transaction(async (t) => {
            const currentUser = await User.findByPk(senderId, { lock: t.LOCK.UPDATE, transaction: t });
            if (!currentUser) return { status: 404, error: 'Usuário logado não encontrado.' };

            const now = new Date();
            const status = currentUser.getCutucadasStatus();

            if (status.remainingGlobalCutucadas <= 0) {
                return { status: 429, error: 'Você já deu sua cutucada geral nesta hora. Tente novamente mais tarde!' };
            }

            currentUser.lastCutucadaGeral = now;
            await currentUser.save({ transaction: t });
            return { status: 200 };
        });

        if (txResult.status !== 200) {
            return res.status(txResult.status).json({ success: false, error: txResult.error });
        }

        // Cria o registro da cutucada global
        await Cutucada.create({
            senderUserId: senderId,
            targetUserId: null,
            message: message || null,
            isGlobal: true
        });

        // Busca todos os usuários, menos o remetente
        const users = await User.findAll({
            where: { id: { [Op.ne]: senderId } },
            include: [{ model: PushSubscription, as: 'pushSubscriptions' }]
        });

        const title = `Alguém cutucou geral!`;
        const body = message || 'Geral foi cutucado!';
        const link = `/cutucar`;

        const notificationsData = users.map(u => ({
            targetUserId: u.id,
            type: 'cutucado',
            title,
            body,
            link
        }));

        // Cria notificações em lote
        await Notification.bulkCreate(notificationsData);

        const io = req.app.get('io');
        const payload = JSON.stringify({ title, body, icon: '/images/Teco.webp', url: link });

        // Dispara Socket e Push para todos
        for (const u of users) {
            if (io) io.to(`user_${u.id}`).emit('newNotification', { type: 'cutucado' });
            await sendPushToSubscriptions(u.pushSubscriptions, payload);
        }

        res.json({ success: true, message: 'Cutucada geral enviada com sucesso!' });
    } catch (err) {
        console.error('[Cutucar Geral API]', err);
        res.status(500).json({ success: false, error: 'Erro ao enviar cutucada geral.' });
    }
});

// GET /api/cutucadas/history
router.get('/history', async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = 20;
        const offset = (page - 1) * limit;

        const { count, rows } = await Cutucada.findAndCountAll({
            attributes: ['id', 'message', 'isGlobal', 'createdAt'], // Omite senderUserId
            include: [{
                model: User,
                as: 'target', // Alias definido na associação
                attributes: ['username']
            }],
            order: [['createdAt', 'DESC']],
            limit,
            offset
        });

        const hasMore = offset + rows.length < count;

        res.json({ success: true, data: rows, hasMore });
    } catch (err) {
        console.error('[Cutucar History API]', err);
        res.status(500).json({ success: false, error: 'Erro ao buscar histórico.' });
    }
});

module.exports = router;

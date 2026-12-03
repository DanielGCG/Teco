const express = require('express');
const router = express.Router();
const { PushSubscription } = require('../models');
const { publicVapidKey } = require('../utils/webpush');

// Envia a chave publica para o client
router.get('/vapidPublicKey', (req, res) => {
    res.json({ publicKey: publicVapidKey });
});

// Salva a inscrição do usuário no banco
router.post('/subscribe', async (req, res) => {
    const subscription = req.body || {};
    const userId = req.user.id;

    if (typeof subscription.endpoint !== 'string' || !subscription.endpoint.startsWith('https://') || !subscription.keys?.p256dh || !subscription.keys?.auth) {
        return res.status(400).json({ error: 'Dados de inscrição push inválidos.' });
    }

    try {
        // Verifica se a inscrição já existe para não duplicar
        const existing = await PushSubscription.findOne({ where: { endpoint: subscription.endpoint } });
        
        if (!existing) {
            await PushSubscription.create({
                userId,
                endpoint: subscription.endpoint,
                p256dh: subscription.keys.p256dh,
                auth: subscription.keys.auth
            });
        } else if (existing.userId !== userId) {
            await existing.update({
                userId,
                p256dh: subscription.keys.p256dh,
                auth: subscription.keys.auth
            });
        }
        res.status(201).json({ success: true, message: 'Inscrição salva com sucesso.' });
    } catch (error) {
        console.error('[Push API] Erro ao salvar subscription:', error);
        res.status(500).json({ error: 'Erro ao salvar inscrição' });
    }
});

// Remove a inscrição do usuário no banco
router.post('/unsubscribe', async (req, res) => {
    const { endpoint } = req.body;
    const userId = req.user.id;

    try {
        await PushSubscription.destroy({ where: { endpoint: endpoint, userId: userId } });
        res.status(200).json({ success: true, message: 'Inscrição removida com sucesso.' });
    } catch (error) {
        console.error('[Push API] Erro ao remover subscription:', error);
        res.status(500).json({ error: 'Erro ao remover inscrição' });
    }
});

module.exports = router;
const express = require('express');
const router = express.Router();
const { Item, SystemConfig } = require('../../models');
const systemConfigMiddleware = require('../../middlewares/systemConfigMiddleware');
const { sanitizeImageUrl } = require('../../utils/sanitize');

const VALID_TYPES = new Set(['food', 'water', 'soap', 'toy']);

// Lista todos os itens
router.get('/items', async (req, res) => {
    try {
        const items = await Item.findAll({ order: [['type', 'ASC'], ['name', 'ASC']] });
        res.json(items);
    } catch (err) {
        console.error('[Admin Pet] Erro ao listar itens:', err);
        res.status(500).json({ error: 'Erro ao listar itens.' });
    }
});

// Cria ou atualiza item
router.post('/items', async (req, res) => {
    try {
        const { publicid, name, type, value, imageurl } = req.body || {};
        const cleanName = typeof name === 'string' ? name.trim().slice(0, 64) : '';
        const numValue = parseInt(value, 10);

        if (!cleanName) return res.status(400).json({ error: 'Nome do item é obrigatório.' });
        if (!VALID_TYPES.has(type)) return res.status(400).json({ error: 'Tipo de item inválido.' });
        if (isNaN(numValue) || numValue < 1 || numValue > 100) {
            return res.status(400).json({ error: 'Valor de recuperação deve ser entre 1 e 100.' });
        }

        const payload = {
            name: cleanName,
            type,
            value: numValue,
            imageurl: sanitizeImageUrl(imageurl)
        };

        if (publicid) {
            const [updated] = await Item.update(payload, { where: { publicid } });
            if (!updated) return res.status(404).json({ error: 'Item não encontrado.' });
        } else {
            await Item.create(payload);
        }
        res.json({ success: true });
    } catch (err) {
        console.error('[Admin Pet] Erro ao salvar item:', err);
        res.status(500).json({ error: 'Erro ao salvar item.' });
    }
});

// Deleta item
router.delete('/items/:publicid', async (req, res) => {
    try {
        await Item.destroy({ where: { publicid: req.params.publicid } });
        res.json({ success: true });
    } catch (err) {
        console.error('[Admin Pet] Erro ao deletar item:', err);
        res.status(500).json({ error: 'Erro ao deletar item.' });
    }
});

// Atualiza configuração do Resgate Diário
router.post('/claim-config', async (req, res) => {
    try {
        const { configJson } = req.body || {};
        const parsed = JSON.parse(configJson);
        if (!Array.isArray(parsed)) {
            return res.status(400).json({ error: 'A configuração do pacote deve ser uma lista JSON.' });
        }

        const normalized = JSON.stringify(parsed);
        const [config, created] = await SystemConfig.findOrCreate({
            where: { key: 'gotchi_daily_claim' },
            defaults: { value: normalized, description: 'Resgate diário de itens do BoteGotchi' }
        });
        if (!created) {
            config.value = normalized;
            await config.save();
        }

        systemConfigMiddleware.clearCache();
        res.json({ success: true });
    } catch (err) {
        res.status(400).json({ error: 'JSON inválido ou erro ao salvar.' });
    }
});

router.get('/claim-config', async (req, res) => {
    try {
        const configValue = req.systemConfig ? req.systemConfig.gotchi_daily_claim : null;
        res.json({ configJson: configValue || '[]' });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar configuração.' });
    }
});

module.exports = router;

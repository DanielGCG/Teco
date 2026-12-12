const express = require('express');
const router = express.Router();
const { SystemConfig, LegalDocument } = require('../../models');
const { runGarbageCollector } = require('../../utils/garbageCollector');
const systemConfigMiddleware = require('../../middlewares/systemConfigMiddleware');
const { authMiddleware, clearConsentCache } = require('../../middlewares/authMiddleware');

const requireDono = authMiddleware(1);
const requireAdmin = authMiddleware(5);

// Chaves que Moderadores (roleId <= 10) podem visualizar e alterar
const MOD_ALLOWED_CONFIG_KEYS = new Set(['marquee', 'index_carousel', 'navbar_banners']);

// @route   GET /api/admin/config
// @desc    Obtém todas as configurações do sistema (Admin)
router.get('/', requireAdmin, async (req, res) => {
    try {
        const configs = await SystemConfig.findAll();
        res.json(configs);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro ao buscar configurações' });
    }
});

// @route   GET /api/admin/config/legal-document
// @desc    Obtém os termos mais recentes (Dono)
router.get('/legal-document', requireDono, async (req, res) => {
    try {
        const latestDoc = await LegalDocument.findOne({ order: [['version', 'DESC']] });
        if (latestDoc) {
            res.json(latestDoc);
        } else {
            res.json({ version: 0, termsText: '', privacyText: '' });
        }
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro ao buscar termos' });
    }
});

// @route   POST /api/admin/config/legal-document
// @desc    Salva uma nova versão dos termos (Dono)
router.post('/legal-document', requireDono, async (req, res) => {
    const { termsText, privacyText, incrementVersion } = req.body;
    try {
        const latestDoc = await LegalDocument.findOne({ order: [['version', 'DESC']] });
        let newVersion = latestDoc ? latestDoc.version : 0;
        
        if (incrementVersion || newVersion === 0) {
            newVersion++;
            await LegalDocument.create({
                version: newVersion,
                termsText,
                privacyText
            });
        } else {
            // Se não incrementa, apenas atualiza o último
            await latestDoc.update({
                termsText,
                privacyText
            });
        }
        
        clearConsentCache();
        res.json({ message: 'Termos salvos com sucesso', version: newVersion });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro ao salvar termos' });
    }
});

// @route   GET /api/admin/config/:key
// @desc    Obtém uma configuração específica (Mod para marquee/index_carousel, Admin para demais)
router.get('/:key', async (req, res) => {
    const key = req.params.key;
    if (req.user.roleId > 5 && !MOD_ALLOWED_CONFIG_KEYS.has(key)) {
        return res.status(403).json({ message: 'Acesso negado: nível de privilégio insuficiente.' });
    }

    try {
        const config = await SystemConfig.findOne({ where: { key } });
        if (!config) {
            return res.status(404).json({ message: 'Configuração não encontrada' });
        }
        res.json(config);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro ao buscar configuração' });
    }
});

// @route   POST /api/admin/config
// @desc    Cria ou atualiza uma configuração (Mod para marquee/index_carousel, Admin para demais)
router.post('/', async (req, res) => {
    const { key, value, description } = req.body;
    
    if (!key || value === undefined) {
        return res.status(400).json({ message: 'Chave e valor são obrigatórios' });
    }

    if (req.user.roleId > 5 && !MOD_ALLOWED_CONFIG_KEYS.has(key)) {
        return res.status(403).json({ message: 'Acesso negado: nível de privilégio insuficiente para alterar esta configuração.' });
    }

    try {
        const [config, created] = await SystemConfig.findOrCreate({
            where: { key },
            defaults: { value, description }
        });

        if (!created) {
            config.value = value;
            if (description) config.description = description;
            await config.save();
        }

        // Limpa o cache para que a alteração tenha efeito imediato no site todo
        systemConfigMiddleware.clearCache();

        res.json({ message: 'Configuração salva com sucesso', config });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro ao salvar configuração' });
    }
});

// @route   POST /api/admin/config/sync-files
// @desc    Executa manualmente o Garbage Collector de arquivos (Admin)
router.post('/sync-files', requireAdmin, async (req, res) => {
    try {
        const result = await runGarbageCollector();
        if (result && !result.error) {
            res.json({ message: 'Sincronização iniciada/concluída com sucesso', details: result });
        } else {
            res.status(500).json({ message: 'Erro ao executar o Garbage Collector', error: result?.error });
        }
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro interno ao sincronizar arquivos' });
    }
});

module.exports = router;

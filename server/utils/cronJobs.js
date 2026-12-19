const cron = require('node-cron');
const { Op } = require('sequelize');
const { UserSession, Notification } = require('../models');
const { verificarPets } = require('../services/petService');
const { verificarRotacao } = require('../services/imagemDoDiaService');
const { runGarbageCollector } = require('./garbageCollector');

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

async function limparDadosAntigos() {
    const now = new Date();
    const cutoff = new Date(now.getTime() - THIRTY_DAYS_MS);

    const [sessoes, notificacoes] = await Promise.all([
        UserSession.destroy({ where: { expiresat: { [Op.lt]: now } } }),
        Notification.destroy({ where: { readat: { [Op.lt]: cutoff } } })
    ]);

    if (sessoes > 0 || notificacoes > 0) {
        console.log(`[Cron Jobs] Limpeza diária: ${sessoes} sessão(ões) expirada(s), ${notificacoes} notificação(ões) antiga(s) removida(s).`);
    }
}

function startCronJobs(io) {
    console.log('[Cron Jobs] Iniciando rotinas agendadas (Imagem do Dia, Pet, GC & Limpeza)...');

    // 1. Rotação da Imagem do Dia (Diariamente às 00:00)
    cron.schedule('0 0 * * *', async () => {
        try {
            await verificarRotacao(io);
        } catch (error) {
            console.error('[Cron Jobs] Erro na rotação da Imagem do Dia:', error);
        }
    });

    // 2. Monitor do BoteGotchi (A cada 10 minutos)
    cron.schedule('*/10 * * * *', async () => {
        try {
            await verificarPets();
        } catch (error) {
            console.error('[Cron Jobs] Erro na verificação dos pets:', error);
        }
    });

    // 3. Garbage Collector de Arquivos (Diariamente às 03:00)
    cron.schedule('0 3 * * *', async () => {
        try {
            await runGarbageCollector();
        } catch (error) {
            console.error('[Cron Jobs] Erro no Garbage Collector:', error);
        }
    });

    // 4. Limpeza de sessões expiradas e notificações lidas > 30 dias (Diariamente às 04:00)
    cron.schedule('0 4 * * *', async () => {
        try {
            await limparDadosAntigos();
        } catch (error) {
            console.error('[Cron Jobs] Erro na limpeza diária:', error);
        }
    });
}

module.exports = { startCronJobs };

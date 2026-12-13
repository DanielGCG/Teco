const cron = require('node-cron');
const { Pet, User, PushSubscription } = require('../models');
const { sendPushToSubscriptions } = require('./webpush');
const { createNotification } = require('../api/notifications');
const { STAT_CONFIG, LOW_LEVEL_THRESHOLD, applyDecay, getDeathMessage, getClaimInfo } = require('./petLogic');

const NEED_LABELS = { fome: 'comida', sede: 'água', limpeza: 'banho', diversao: 'brincar', sono: 'dormir' };
const { checkAndRotateImage } = require('./iotdLogic');
const { runGarbageCollector } = require('./garbageCollector');

const sendPushToUser = (user, payloadStr) => sendPushToSubscriptions(user?.pushSubscriptions, payloadStr);

function startCronJobs(io) {
    console.log('[Cron Jobs] Iniciando rotinas agendadas (Pet & Rotação de Imagens)...');

    // 1. Rotação da Imagem do Dia (Diariamente às 00:00)
    cron.schedule('0 0 * * *', async () => {
        try {
            console.log('[Cron Jobs] Verificando rotação da Imagem do Dia...');
            await checkAndRotateImage(io);
        } catch (error) {
            console.error('[Cron Jobs] Erro no CRON de rotação de imagem:', error);
        }
    });

    // 2. Monitor do BoteGotchi (A cada 5 minutos)
    cron.schedule('*/5 * * * *', async () => {
        try {
            const pets = await Pet.findAll({
                where: { dead: false },
                include: [{
                    model: User,
                    as: 'owner',
                    include: [{
                        model: PushSubscription,
                        as: 'pushSubscriptions'
                    }]
                }]
            });

            const now = new Date();

            for (const pet of pets) {
                const wasSleeping = !!pet.sleeping;
                applyDecay(pet, now);

                // Se o pet morreu nesse tick
                if (pet.dead) {
                    await pet.save();
                    if (!pet.owner) continue;

                    const causeStr = getDeathMessage(pet);

                    await createNotification({
                        userId: pet.owner.id,
                        type: 'info',
                        title: 'Seu BoteGotchi faleceu 🪦',
                        body: `O(a) ${pet.name} ${causeStr}`,
                        link: '/pet/cemiterio'
                    });

                    await sendPushToUser(pet.owner, JSON.stringify({
                        title: 'Descanse em paz...',
                        body: `O(a) ${pet.name} ${causeStr} Ele agora descansa no cemitério.`,
                        icon: '/images/Teco.webp',
                        url: '/pet/cemiterio'
                    }));
                    continue;
                }

                let dirty = wasSleeping && !pet.sleeping;

                // Verifica Resgate Diário
                const claimInfo = getClaimInfo(pet, now);
                if (claimInfo.canClaim && pet.claimNotifiedFor !== claimInfo.cycleKey) {
                    pet.claimNotifiedFor = claimInfo.cycleKey;
                    dirty = true;
                    if (pet.owner) {
                        await sendPushToUser(pet.owner, JSON.stringify({
                            title: 'Presente para o seu BoteGotchi!',
                            body: `O resgate diário de suprimentos do ${pet.name} já está disponível!`,
                            icon: '/images/Teco.webp',
                            url: '/pet'
                        }));
                    }
                }

                // Verifica Níveis e Avisos (urgência fatal só considera stats com deathCause)
                const fatalStats = STAT_CONFIG.filter(s => s.deathCause).map(s => pet[s.key]);
                const lowestFatal = Math.min(...fatalStats);

                const necessidades = STAT_CONFIG
                    .filter(s => !(s.key === 'sono' && pet.sleeping) && pet[s.key] < LOW_LEVEL_THRESHOLD)
                    .map(s => NEED_LABELS[s.key]);

                let shouldWarn = false;
                let newWarningsSent = pet.warningsSent;

                if (lowestFatal < -80 && pet.warningsSent < 3) {
                    shouldWarn = true;
                    newWarningsSent = 3;
                } else if (lowestFatal < 0 && pet.warningsSent < 2) {
                    shouldWarn = true;
                    newWarningsSent = 2;
                } else if (necessidades.length > 0 && pet.warningsSent < 1) {
                    shouldWarn = true;
                    newWarningsSent = 1;
                } else if (necessidades.length === 0) {
                    newWarningsSent = 0;
                }

                if (shouldWarn && necessidades.length > 0 && pet.owner) {
                    const urgencia = newWarningsSent === 3 ? 'ÚLTIMO AVISO! '
                        : newWarningsSent === 2 ? 'AVISO CRÍTICO! ' : '';

                    await sendPushToUser(pet.owner, JSON.stringify({
                        title: 'Seu BoteGotchi precisa de você!',
                        body: `${urgencia}O(a) ${pet.name} está precisando muito de: ${necessidades.join(', ')}.`,
                        icon: '/images/Teco.webp',
                        url: '/pet'
                    }));
                }

                if (newWarningsSent !== pet.warningsSent) {
                    pet.warningsSent = newWarningsSent;
                    dirty = true;
                }

                if (dirty) await pet.save();
            }
        } catch (error) {
            console.error('[Cron Jobs] Erro na verificação dos pets:', error);
        }
    });

    // 3. Garbage Collector de Arquivos (Diariamente às 03:00)
    cron.schedule('0 3 * * *', async () => {
        try {
            console.log('[Cron Jobs] Executando Garbage Collector de Arquivos...');
            await runGarbageCollector();
        } catch (error) {
            console.error('[Cron Jobs] Erro no CRON do Garbage Collector:', error);
        }
    });
}

module.exports = { startCronJobs };

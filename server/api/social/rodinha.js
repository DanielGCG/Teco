const express = require('express');
const RodinhaRouter = express.Router();
const { User, Rodinha, Follow } = require('../../models');
const { Op } = require('sequelize');

// GET /rodinha/contacts - Obter todos os seguidores e se estão na rodinha
RodinhaRouter.get('/contacts', async (req, res) => {
    try {
        const userId = req.user.id;
        
        // Buscar quem o usuário já segue
        const following = await Follow.findAll({
            where: { followerUserId: userId },
            include: [{
                model: User,
                as: 'followed',
                attributes: ['id', 'username', 'profileimage', 'publicid']
            }]
        });

        // Buscar membros atuais da rodinha
        const rodinha = await Rodinha.findAll({
            where: { userId: userId },
            attributes: ['targetUserId']
        });
        const rodinhaIds = rodinha.map(r => r.targetUserId);

        const contacts = following.map(f => ({
            username: f.followed.username,
            profileimage: f.followed.profileimage,
            publicid: f.followed.publicid,
            isRodinha: rodinhaIds.includes(f.followed.id)
        }));

        res.json({ contacts });
    } catch (err) {
        console.error('Erro ao buscar contatos da rodinha:', err);
        res.status(500).json({ error: 'Erro ao buscar contatos.' });
    }
});

// POST /rodinha - Salvar a configuração completa da rodinha
RodinhaRouter.post('/', async (req, res) => {
    try {
        const userId = req.user.id;
        const selectedPublicIds = req.body.selectedPublicIds;

        if (!Array.isArray(selectedPublicIds)) {
            return res.status(400).json({ error: 'Lista de usuários inválida.' });
        }

        // Resolve publicids para IDs internos válidos (ignorando o próprio usuário)
        const targetUsers = selectedPublicIds.length > 0
            ? await User.findAll({
                where: { publicid: { [Op.in]: selectedPublicIds }, id: { [Op.ne]: userId } },
                attributes: ['id']
            })
            : [];

        // Remover todos os atuais e inserir os novos
        await Rodinha.destroy({ where: { userId } });

        if (targetUsers.length > 0) {
            await Rodinha.bulkCreate(targetUsers.map(u => ({ userId, targetUserId: u.id })));
        }

        res.json({ message: 'Rodinha salva com sucesso.' });
    } catch (err) {
        console.error('Erro ao salvar rodinha:', err);
        res.status(500).json({ error: 'Erro interno.' });
    }
});

module.exports = RodinhaRouter;

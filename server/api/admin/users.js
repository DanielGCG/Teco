const express = require("express");
const AdminUsersRouter = express.Router();
const { User, UserSession, Role, Galeria, GaleriaItem, GaleriaContributor } = require("../../models");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const { Op } = require("sequelize");
const { Resend } = require("resend");
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

function checkHierarchy(actor, target, { allowOwnerSelf = true, selfMsg = "Você não pode realizar esta ação na própria conta" } = {}) {
    if (actor.id == target.id && (!allowOwnerSelf || actor.roleId > 1)) return selfMsg;
    if (actor.roleId > 1 && actor.roleId >= target.roleId && actor.id != target.id) {
        return "Você não tem permissão para modificar usuários com cargo igual ou superior ao seu";
    }
    return null;
}

// GET /admin/users - Listar todos usuários (admin)
// Suporta ?search= para busca parcial
AdminUsersRouter.get('/', async (req, res) => {
    try {
        const { search } = req.query;
        let whereClause = {};

        if (search) {
            let term = search.trim().toLowerCase();
            if (term.startsWith('@')) term = term.substring(1);
            whereClause = {
                username: { [Op.like]: `%${term}%` }
            };
        }

        const users = await User.findAll({
            where: whereClause,
            attributes: ['publicid', 'username', 'roleId', 'profileimage', 'bio', 'createdat', 'lastaccess'],
            limit: 20
        });
        res.json(users);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao listar usuários" });
    }
});

// GET /admin/users/:publicid - Obter um único usuário (admin)
AdminUsersRouter.get('/:publicid', async (req, res) => {
    try {
        const user = await User.findOne({
            where: { publicid: req.params.publicid },
            attributes: ['publicid', 'username', 'roleId', 'profileimage', 'bio', 'createdat', 'lastaccess']
        });
        if (!user) return res.status(404).json({ message: "Usuário não encontrado" });
        res.json(user);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao buscar usuário" });
    }
});

// PUT /admin/users/:publicid - Atualizar qualquer usuário (admin)
AdminUsersRouter.put('/:publicid', async (req, res) => {
    const publicid = req.params.publicid;
    const { username, roleId, bio } = req.body;

    if (!username) return res.status(400).json({ message: "Username é obrigatório" });

    try {
        // Busca o usuário alvo
        const targetUser = await User.findOne({ where: { publicid } });

        if (!targetUser) {
            return res.status(404).json({ message: "Usuário não encontrado" });
        }

        const userId = targetUser.id;

        const hierarchyError = checkHierarchy(req.user, targetUser, {
            selfMsg: "Você não pode editar seu próprio usuário administrativamente (use a página de perfil)"
        });
        if (hierarchyError) return res.status(403).json({ message: hierarchyError });

        // Normaliza o username
        let nomeUser = username.trim();
        if (!nomeUser.startsWith('@')) nomeUser = '@' + nomeUser;
        if (nomeUser.length > 16) nomeUser = nomeUser.slice(0, 16);
        nomeUser = nomeUser.toLowerCase();

        // Valida e impede a concessão de um cargo igual ou superior ao seu próprio, exceto Dono
        let parsedRoleId = undefined;
        if (roleId !== undefined && roleId !== null && roleId !== '') {
            parsedRoleId = parseInt(roleId, 10);
            if (!Number.isInteger(parsedRoleId)) {
                return res.status(400).json({ message: "Cargo inválido" });
            }
            const roleExists = await Role.findByPk(parsedRoleId);
            if (!roleExists) {
                return res.status(400).json({ message: "Cargo não encontrado" });
            }
            if (req.user.roleId > 1 && req.user.roleId >= parsedRoleId) {
                return res.status(403).json({ message: "Você não tem permissão para conceder um cargo igual ou superior ao seu" });
            }
        }

        // Verifica se username já está em uso por outro usuário
        const existing = await User.findOne({
            where: {
                username: nomeUser,
                id: { [Op.ne]: userId }
            }
        });

        if (existing) {
            return res.status(409).json({ message: "Username já está em uso" });
        }

        // Atualiza o usuário
        await targetUser.update({
            username: nomeUser,
            roleId: parsedRoleId !== undefined ? parsedRoleId : targetUser.roleId,
            bio: bio !== undefined ? bio : targetUser.bio
        });

        res.json({ message: "Usuário atualizado com sucesso" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao atualizar usuário" });
    }
});

// PUT /admin/users/:publicid/reset-password - Gera senha temporária e envia direto para o e-mail do usuário
AdminUsersRouter.put('/:publicid/reset-password', async (req, res) => {
    const publicid = req.params.publicid;

    if (!resend) {
        return res.status(500).json({ message: "Serviço de e-mail não configurado no servidor." });
    }

    try {
        const targetUser = await User.findOne({ where: { publicid } });

        if (!targetUser) {
            return res.status(404).json({ message: "Usuário não encontrado" });
        }

        const hierarchyError = checkHierarchy(req.user, targetUser, {
            selfMsg: "Use a rota de perfil para alterar sua própria senha"
        });
        if (hierarchyError) return res.status(403).json({ message: hierarchyError });

        if (!targetUser.email) {
            return res.status(400).json({ message: "Usuário não possui e-mail cadastrado." });
        }

        const tempPassword = crypto.randomBytes(8).toString('base64url');
        const safeUsername = String(targetUser.username || '').replace(/[<>&"']/g, '');

        // Envia o e-mail antes de sobrescrever a senha (evita trancar a conta se o envio falhar)
        const { error: mailError } = await resend.emails.send({
            from: 'Teco <noreply@sitedoboteco.com.br>',
            to: targetUser.email,
            subject: 'Sua senha no Teco foi redefinida',
            html: `<p>Olá ${safeUsername},</p><p>Um administrador redefiniu sua senha no Teco. Sua nova senha temporária é:</p><p><strong>${tempPassword}</strong></p><p>Por segurança, faça login e altere sua senha na página de edição de perfil assim que possível.</p>`
        });
        if (mailError) {
            console.error('[Admin Reset Password] Erro ao enviar e-mail:', mailError);
            return res.status(502).json({ message: "Falha ao enviar e-mail com a nova senha." });
        }

        // Atualiza a senha e revoga todas as sessões ativas do usuário alvo
        const hash = await bcrypt.hash(tempPassword, 10);
        await targetUser.update({ passwordhash: hash });
        await UserSession.destroy({ where: { userId: targetUser.id } });

        res.json({ message: "Nova senha temporária enviada para o e-mail do usuário." });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao resetar senha" });
    }
});

// PUT /admin/users/:publicid/update-email - Atualizar email de qualquer usuário (admin)
AdminUsersRouter.put('/:publicid/update-email', async (req, res) => {
    const publicid = req.params.publicid;
    const { newEmail } = req.body;

    if (!newEmail || !newEmail.includes('@')) {
        return res.status(400).json({ message: "E-mail inválido" });
    }

    try {
        const targetUser = await User.findOne({ where: { publicid } });

        if (!targetUser) {
            return res.status(404).json({ message: "Usuário não encontrado" });
        }

        const userId = targetUser.id;

        const hierarchyError = checkHierarchy(req.user, targetUser, {
            selfMsg: "Use a rota de perfil para alterar seu próprio e-mail"
        });
        if (hierarchyError) return res.status(403).json({ message: hierarchyError });

        // Verifica se email já está em uso por outro usuário
        const existing = await User.findOne({
            where: {
                email: newEmail,
                id: { [Op.ne]: userId }
            }
        });

        if (existing) {
            return res.status(409).json({ message: "E-mail já está em uso" });
        }

        // Atualiza o email (marcando como verificado, pois foi admin quem alterou)
        await targetUser.update({ 
            email: newEmail,
            emailVerified: true 
        });

        res.json({ message: "E-mail atualizado com sucesso" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao atualizar e-mail" });
    }
});

// DELETE /admin/users/:publicid - Deletar qualquer usuário (admin)
AdminUsersRouter.delete('/:publicid', async (req, res) => {
    const publicid = req.params.publicid;

    try {
        const targetUser = await User.findOne({ where: { publicid } });

        if (!targetUser) {
            return res.status(404).json({ message: "Usuário não encontrado" });
        }

        const userId = targetUser.id;

        const hierarchyError = checkHierarchy(req.user, targetUser, {
            allowOwnerSelf: false,
            selfMsg: "Você não pode deletar sua própria conta"
        });
        if (hierarchyError) return res.status(403).json({ message: hierarchyError });

        // Verifica se é o último dono
        if (targetUser.roleId === 1) {
            const ownerCount = await User.count({ where: { roleId: 1 } });
            if (ownerCount <= 1) {
                return res.status(403).json({ message: "Não é possível deletar o último dono do sistema" });
            }
        }

        // --- Exclusão em cascata de Galerias ---
        // Pega todas as galerias onde este usuário é o dono
        const userGalleries = await Galeria.findAll({ where: { createdbyUserId: userId } });
        for (const galeria of userGalleries) {
            // 1. Exclui todos os itens dessa galeria
            await GaleriaItem.destroy({ where: { galleryId: galeria.id } });
            
            // 2. Remove todos os colaboradores dessa galeria
            await GaleriaContributor.destroy({ where: { galleryId: galeria.id } });
            
            // 3. Deleta a própria galeria
            await galeria.destroy();
        }

        // E também remove este usuário como colaborador de qualquer outra galeria
        await GaleriaContributor.destroy({ where: { userId: userId } });
        // ----------------------------------------

        // Revoga todas as sessões ativas do usuário antes de excluir
        await UserSession.destroy({ where: { userId } });

        await targetUser.destroy();

        res.json({ message: "Usuário deletado com sucesso" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Erro ao deletar usuário" });
    }
});

module.exports = AdminUsersRouter;

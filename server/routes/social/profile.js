const express = require("express");
const PerfilRouter = express.Router();
const { renderPage } = require("../../utils/render");
const { User, Role } = require("../../models");

const getPageBgLocals = (user) => {
    const pageBgColor = user?.backgroundcolor || undefined;
    const pageBgImage = user?.backgroundimage || undefined;
    return {
        pageBgColor,
        pageBgImage,
        pageBgRepeat: pageBgImage ? user.backgroundfill : undefined,
        ignoreGlobalBg: Boolean(pageBgColor || pageBgImage)
    };
};

PerfilRouter.get('/editar', async (req, res, next) => {
    renderPage(req, res, 'pages/social/profile-edit', {
        title: 'Editar perfil',
        description: 'Edite seu perfil!',
        locals: getPageBgLocals(req.user)
    });
});

PerfilRouter.get('/:username', async (req, res, next) => {
    if (!req.params.username.startsWith('@')) {
        return next();
    }
    
    const targetUser = await User.findOne({
        where: { username: req.params.username },
        attributes: ['publicid', 'username', 'bannerimage', 'backgroundimage', 'backgroundcolor', 'backgroundfill', 'profileimage', 'bio', 'pronouns', 'postcount', 'createdat', 'lastaccess', 'roleId', 'listenbrainzusername'],
        include: [{ model: Role, as: 'role', attributes: ['name'] }]
    });

    renderPage(req, res, 'pages/social/profile', {
        title: 'Perfil',
        description: 'Seu perfil',
        locals: {
            username: req.params.username,
            initialProfile: targetUser ? targetUser.toJSON() : null,
            ...getPageBgLocals(targetUser)
        }
    });
});

PerfilRouter.get('/:username/status/:postId', async (req, res, next) => {
    if (!req.params.username.startsWith('@')) {
        return next();
    }
    renderPage(req, res, 'pages/social/post-details', {
        title: 'Post',
        description: 'Veja o post',
        locals: {
            username: req.params.username,
            postId: req.params.postId
        }
    });
});

module.exports = PerfilRouter;
const express = require("express");
const PerfilRouter = express.Router();
const { renderPage } = require("../../utils/render");
const { User, Role } = require("../../models");

PerfilRouter.get('/editar', async (req, res, next) => {
    let pageBgColor, pageBgImage, pageBgRepeat;
    if (req.user) {
        pageBgColor = req.user.backgroundcolor;
        pageBgImage = req.user.backgroundimage;
        pageBgRepeat = req.user.backgroundfill;
    }
    renderPage(req, res, 'pages/social/profile-edit', {
        title: 'Editar perfil',
        description: 'Edite seu perfil!',
        locals: {
            pageBgColor,
            pageBgImage,
            pageBgRepeat,
            ignoreGlobalBg: true
        }
    });
});

PerfilRouter.get('/:username', async (req, res, next) => {
    if (!req.params.username.startsWith('@')) {
        return next();
    }
    
    const targetUser = await User.findOne({
        where: { username: req.params.username },
        attributes: ['publicid', 'username', 'bannerimage', 'backgroundimage', 'backgroundcolor', 'backgroundfill', 'profileimage', 'bio', 'pronouns', 'postcount', 'createdat', 'lastaccess', 'roleId', 'lastfmusername'],
        include: [{ model: Role, as: 'role', attributes: ['name'] }]
    });
    let pageBgColor, pageBgImage, pageBgRepeat;
    if (targetUser) {
        pageBgColor = targetUser.backgroundcolor;
        pageBgImage = targetUser.backgroundimage;
        pageBgRepeat = targetUser.backgroundfill;
    }

    renderPage(req, res, 'pages/social/profile', {
        title: 'Perfil',
        description: 'Seu perfil',
        locals: {
            username: req.params.username,
            initialProfile: targetUser ? targetUser.toJSON() : null,
            pageBgColor,
            pageBgImage,
            pageBgRepeat,
            ignoreGlobalBg: true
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
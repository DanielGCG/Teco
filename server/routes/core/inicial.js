const express = require("express");
const InicialRouter = express.Router();
const { renderStaticPage, renderPage } = require("../../utils/render");
const imagemDoDiaService = require("../../services/imagemDoDiaService");
const configService = require("../../services/configService");

InicialRouter.get('/', async (req, res) => {
    try {
        let indexCarousel = [];
        if (req.systemConfig?.index_carousel) {
            try { indexCarousel = JSON.parse(req.systemConfig.index_carousel); } catch {}
        }

        const iotdRes = await imagemDoDiaService.obterAtual(req.app.get('io'));
        const activeIotd = iotdRes.status === 200 ? iotdRes.body : null;

        renderPage(req, res, 'pages/index', {
            title: 'Site do Boteco - Início',
            description: 'Página inicial do Boteco',
            locals: {
                indexCarousel,
                imagemDoDia: activeIotd ? (typeof activeIotd.toJSON === 'function' ? activeIotd.toJSON() : activeIotd) : null
            }
        });
    } catch (err) {
        console.error(err);
        res.status(500).send("Erro interno");
    }
});

InicialRouter.get('/feed', renderStaticPage('pages/feed', {
    title: 'Feed do Boteco',
    description: 'Feed de postagens'
}));

InicialRouter.get('/register', async (req, res) => {
    try {
        const { body: doc } = await configService.obterDocumentoLegal();
        renderStaticPage('pages/auth/register', {
            title: 'Registro',
            description: 'Crie sua conta do Teco',
            layout: 'layouts/empty',
            locals: { requireConsent: Boolean(doc?.version) }
        })(req, res);
    } catch (err) {
        console.error(err);
        res.status(500).send("Erro interno");
    }
});

InicialRouter.get('/login', renderStaticPage('pages/auth/login', {
    title: 'Login',
    description: 'Faça login na sua conta do Teco',
    layout: 'layouts/empty'
}));

InicialRouter.get('/termos', async (req, res) => {
    try {
        const { body: doc } = await configService.obterDocumentoLegal();
        renderPage(req, res, 'pages/institucional/termos', {
            title: 'Termos de Uso',
            description: 'Termos de Uso do Teco',
            layout: 'layouts/empty',
            locals: { termsText: doc?.termsText || "Nenhum termo cadastrado." }
        });
    } catch (err) {
        console.error(err);
        res.status(500).send("Erro interno");
    }
});

InicialRouter.get('/privacidade', async (req, res) => {
    try {
        const { body: doc } = await configService.obterDocumentoLegal();
        renderPage(req, res, 'pages/institucional/privacidade', {
            title: 'Política de Privacidade',
            description: 'Política de Privacidade do Teco',
            layout: 'layouts/empty',
            locals: { privacyText: doc?.privacyText || "Nenhuma política de privacidade cadastrada." }
        });
    } catch (err) {
        console.error(err);
        res.status(500).send("Erro interno");
    }
});

InicialRouter.get('/consentimento', async (req, res) => {
    try {
        const { body: doc } = await configService.obterDocumentoLegal();
        const currentConsentVersion = doc?.version || 0;

        if (currentConsentVersion === 0 || (req.user && req.user.consentVersion >= currentConsentVersion)) {
            return res.redirect('/');
        }

        renderPage(req, res, 'pages/auth/consentimento', {
            title: 'Atualização de Termos',
            description: 'Novos Termos de Uso e Privacidade',
            layout: 'layouts/empty',
            locals: { termsText: doc.termsText, privacyText: doc.privacyText }
        });
    } catch (err) {
        console.error(err);
        res.status(500).send("Erro interno");
    }
});

InicialRouter.get('/verificar-email', async (req, res) => {
    if (req.user.emailVerified || req.user.roleId == 1) {
        return res.redirect('/');
    }

    renderPage(req, res, 'pages/auth/verificar-email', {
        title: 'Verifique seu E-mail',
        description: 'Verificação obrigatória anti-spam',
        layout: 'layouts/empty',
        locals: {
            hasEmail: !!req.user.email,
            email: req.user.email
        }
    });
});

module.exports = InicialRouter;

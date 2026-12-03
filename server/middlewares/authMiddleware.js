const { User, UserSession, LegalDocument, Role } = require("../models");
const { Op } = require("sequelize");

const PUBLIC_ROUTES = ['/register', '/login', '/logout', '/validate-session', '/termos', '/privacidade']; // rotas públicas
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;

let consentVersionCache = { value: 0, fetchedAt: 0 };
const getLatestConsentVersion = async () => {
    const now = Date.now();
    if (now - consentVersionCache.fetchedAt >= 60000) {
        const latestDoc = await LegalDocument.findOne({ order: [['version', 'DESC']], attributes: ['version'] });
        consentVersionCache = { value: latestDoc?.version || 0, fetchedAt: now };
    }
    return consentVersionCache.value;
};
const clearConsentCache = () => { consentVersionCache.fetchedAt = 0; };

const deny = (req, res, next, status, message, isApi) => {
    if (!res?.status) return next(new Error(message));
    if (!isApi && req.accepts('html')) {
        if (status === 401) return res.redirect('/login');
        return res.status(status).send(`<!DOCTYPE html><html><head><title>Acesso Negado</title></head><body style="font-family:sans-serif;text-align:center;margin-top:50px;background:#f4f4f4;color:#333;"><h1>Acesso Negado</h1><p>${message}</p><button onclick="window.history.back()" style="padding:10px 20px;cursor:pointer;background:#ddd;border:1px solid #aaa;border-radius:4px;">Voltar</button></body></html>`);
    }
    return res.status(status).json({ message });
};

const setUserCookie = (res, user) => {
    const userData = user.get ? user.get({ plain: true }) : user;
    const userInfo = JSON.stringify({
        publicid: userData.publicid,
        username: userData.username,
        profileimage: userData.profileimage,
        bannerimage: userData.bannerimage,
        backgroundimage: userData.backgroundimage,
        backgroundcolor: userData.backgroundcolor,
        backgroundfill: userData.backgroundfill,
        roleId: userData.roleId,
        bio: userData.bio,
        pronouns: userData.pronouns
    });
    res.cookie('teco_user', Buffer.from(userInfo).toString('base64'), {
        maxAge: 7 * 24 * 60 * 60 * 1000,
        httpOnly: false, // Permitir acesso via JS
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        domain: process.env.COOKIE_DOMAIN || undefined,
        path: '/'
    });
};

// authMiddleware(minRole, refresh = true)
// 1=dono, 5=admin, 10=moderador, 11=boteco, 20=usuário
const authMiddleware = (minRole = 20, refresh = true) => {
    return async (req, res, next) => {
        let isPublic = false;
        const isApi = req.originalUrl.startsWith('/api/');
        try {
            isPublic = PUBLIC_ROUTES.includes(req.path);

            // Se a requisição já passou por um authMiddleware anterior
            if (req.user) {
                if (!isPublic && req.user.roleId > minRole) {
                    return deny(req, res, next, 403, "Acesso negado: nível de privilégio insuficiente.", isApi);
                }
                return next();
            }

            const cookieValue = req.cookies?.session;

            // Se não houver cookie e for rota pública, segue sem usuário
            if (!cookieValue && isPublic) return next();
            if (!cookieValue && !isPublic) return deny(req, res, next, 401, "Sessão não encontrada", isApi);

            // Busca sessão válida
            const session = await UserSession.findOne({
                where: {
                    cookie: cookieValue,
                    expiresat: { [Op.gt]: new Date() }
                },
                include: [{
                    model: User,
                    attributes: ['id', 'publicid', 'username', 'email', 'emailVerified', 'roleId', 'profileimage', 'bannerimage', 'backgroundimage', 'backgroundcolor', 'backgroundfill', 'consentVersion', 'pronouns', 'bio'],
                    include: [{ model: Role, as: 'role', attributes: ['name'] }]
                }]
            });

            // Se sessão for inválida ou o usuário associado não existir mais
            if (!session || !session.User) {
                if (session && !session.User) await session.destroy().catch(() => {});
                if (isPublic) return next();
                return deny(req, res, next, 401, "Sessão inválida ou expirada", isApi);
            }

            const user = session.User;

            // Cargos com valor mais baixo têm mais poderes (ex: 1=dono, 5=admin, 20=usuário)
            if (!isPublic && user.roleId > minRole) {
                return deny(req, res, next, 403, "Acesso negado: nível de privilégio insuficiente.", isApi);
            }

            // Verifica consentimento e e-mail para usuários em rotas restritas
            // Isenta apenas o Dono (Dono = 1) dessas exigências
            if (!isPublic && user.roleId > 1) {
                // 1. Consentimento (com cache de 1 min)
                const currentConsentVersion = await getLatestConsentVersion();

                if (currentConsentVersion > 0 && user.consentVersion < currentConsentVersion) {
                    const consentRoutes = ['/consentimento', '/api/users/consent', '/api/users/delete-account', '/logout', '/api/users/logout'];
                    if (!consentRoutes.includes(req.originalUrl.split('?')[0])) {
                        if (res?.status) {
                            if (req.accepts('html') && !isApi) return res.redirect('/consentimento');
                            return res.status(403).json({ message: "Consentimento obrigatório pendente.", requireConsent: true });
                        }
                        return next(new Error("Consentimento obrigatório pendente."));
                    }
                } 
                // 2. E-mail (só verifica se já consentiu)
                else if (!user.emailVerified) {
                    const emailRoutes = ['/verificar-email', '/api/users/update-email', '/api/users/resend-verification', '/logout', '/api/users/logout'];
                    if (!emailRoutes.includes(req.originalUrl.split('?')[0])) {
                        if (res?.status) {
                            if (req.accepts('html') && !isApi) return res.redirect('/verificar-email');
                            return res.status(403).json({ message: "Verificação de e-mail pendente.", requireEmailVerification: true });
                        }
                        return next(new Error("Verificação de e-mail pendente."));
                    }
                }
            }

            // Renova expiresat no máximo 1x por dia (evita WRITE no banco a cada requisição)
            if (refresh && (new Date(session.expiresat).getTime() - Date.now() < 6 * ONE_DAY_MS)) {
                await session.update({ expiresat: new Date(Date.now() + SEVEN_DAYS_MS) });
            }

            // Anexa informações do usuário
            const userData = user.get ? user.get({ plain: true }) : user;
            req.user = {
                id: userData.id, // Mantém id interno para operações no banco
                publicid: userData.publicid,
                username: userData.username,
                email: userData.email,
                emailVerified: userData.emailVerified,
                roleId: userData.roleId,
                profileimage: userData.profileimage,
                bannerimage: userData.bannerimage,
                backgroundimage: userData.backgroundimage,
                backgroundcolor: userData.backgroundcolor,
                backgroundfill: userData.backgroundfill,
                consentVersion: userData.consentVersion,
                pronouns: userData.pronouns,
                role: userData.role
            };

            if (res.locals) {
                res.locals.loggedUser = req.user;
            }

            // Só atualiza cookie teco_user em páginas ou se estiver ausente (evita Set-Cookie em toda API)
            if (!isApi || !req.cookies?.teco_user) {
                setUserCookie(res, user);
            }

            next();
        } catch (err) {
            console.error("Erro no authMiddleware:", err);
            if (isPublic) return next();
            if (res && res.status) {
                return res.status(500).json({ message: "Erro na autenticação" });
            } else {
                return next(new Error("Erro na autenticação"));
            }
        }
    };
};

const limparSessoesExpiradas = async () => {
    try {
        const result = await UserSession.destroy({
            where: {
                expiresat: { [Op.lt]: new Date() }
            }
        });

        console.log(`[Sessoes] ${result} sessão(ões) expiradas removida(s)`);
    } catch (err) {
        console.error("Erro ao limpar sessões expiradas:", err);
    }
};

// Limpa sessões expiradas a cada hora
setInterval(() => {
    limparSessoesExpiradas();
}, 60 * 60 * 1000); // 60 minutos   

module.exports = { authMiddleware, setUserCookie, clearConsentCache };

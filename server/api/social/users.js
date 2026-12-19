const express = require("express");
const UsersRouter = express.Router();
const { authMiddleware, setUserCookie } = require("../../middlewares/authMiddleware");
const validate = require("../../middlewares/validate");
const userService = require("../../services/userService");
const {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  updatePasswordSchema,
  validateSessionSchema,
  searchUsersSchema
} = require("../../validators/users.validator");

const getBaseUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");

const handle = (fn) => async (req, res) => {
  try {
    const result = await fn(req);
    if (result.sessionCookie) {
      res.cookie("session", result.sessionCookie, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
        domain: process.env.COOKIE_DOMAIN || undefined,
        path: "/"
      });
    }
    if (result.userCookie) setUserCookie(res, result.userCookie);
    if (result.clearAuthCookies) {
      const clearOpts = { domain: process.env.COOKIE_DOMAIN || undefined, path: "/" };
      res.clearCookie("session", clearOpts);
      res.clearCookie("teco_user", clearOpts);
    }
    if (result.redirect) return res.redirect(result.redirect);
    if (result.text !== undefined) return res.status(result.status || 200).send(result.text);
    return res.status(result.status || 200).json(result.body);
  } catch (err) {
    console.error("[Users] Erro interno:", err);
    return res.status(500).json({ message: "Erro interno no servidor." });
  }
};

// Sessão & Autenticação
UsersRouter.post("/validate-session", validate(validateSessionSchema), handle((req) => {
  const cookie = req.body?.cookie || req.headers.cookie?.match(/session=([^;]+)/)?.[1];
  return userService.validarSessao(cookie);
}));
UsersRouter.post("/login",               validate(loginSchema),                                handle((req) => userService.fazerLogin(req.body)));
UsersRouter.post("/register",            validate(registerSchema),                             handle((req) => userService.registrarUsuario(req.body, getBaseUrl(req))));
UsersRouter.post("/logout",                                                                    handle((req) => userService.fazerLogout(req.cookies?.session)));
UsersRouter.get("/verify-email",                                                               handle((req) => userService.verificarEmail(req.query.token)));
UsersRouter.post("/resend-verification", authMiddleware(20),                                   handle((req) => userService.reenviarVerificacao(req.user.id, getBaseUrl(req))));
UsersRouter.post("/update-email",        authMiddleware(20),                                   handle((req) => userService.atualizarEmail(req.user.id, req.body?.email, getBaseUrl(req))));
UsersRouter.post("/consent",             authMiddleware(20),                                   handle((req) => userService.aceitarTermos(req.user.id)));
UsersRouter.delete("/delete-account",    authMiddleware(20),                                   handle((req) => userService.deletarConta(req.user.id, req.body?.password)));

// Perfil, Busca & Música
UsersRouter.get("/me",                                 authMiddleware(20),                                 handle((req) => userService.obterMeuPerfil(req.user.id)));
UsersRouter.put("/me",                                 authMiddleware(20), validate(updateProfileSchema),  handle((req) => userService.atualizarMeuPerfil(req.user, req.body)));
UsersRouter.put("/me/password",                        authMiddleware(20), validate(updatePasswordSchema), handle((req) => userService.atualizarSenha(req.user.id, req.body, req.cookies?.session)));
UsersRouter.get("/buscar",                             authMiddleware(20), validate(searchUsersSchema, "query"), handle((req) => userService.buscarUsuarios(req.user.id, req.query)));
UsersRouter.get("/music-widget/:listenbrainzUser",     authMiddleware(20),                                 handle((req) => userService.obterWidgetMusica(req.params.listenbrainzUser)));
UsersRouter.get("/music-top5/data",                    authMiddleware(20),                                 handle(()    => userService.obterTop5Musica()));
UsersRouter.get("/:username",                          authMiddleware(20),                                 handle((req) => userService.obterPerfilPublico(req.params.username)));

module.exports = UsersRouter;

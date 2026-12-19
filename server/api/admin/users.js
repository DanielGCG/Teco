const express = require("express");
const AdminUsersRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const adminUserService = require("../../services/adminUserService");

const handle = createHandler("Admin Users", { message: "Erro interno ao gerenciar usuários." });

AdminUsersRouter.get("/",                        handle((req) => adminUserService.listarUsuarios(req.query.search)));
AdminUsersRouter.get("/:publicid",               handle((req) => adminUserService.obterUsuario(req.params.publicid)));
AdminUsersRouter.put("/:publicid",               handle((req) => adminUserService.atualizarUsuario(req.user, req.params.publicid, req.body)));
AdminUsersRouter.put("/:publicid/reset-password", handle((req) => adminUserService.resetarSenha(req.user, req.params.publicid)));
AdminUsersRouter.put("/:publicid/update-email",  handle((req) => adminUserService.atualizarEmail(req.user, req.params.publicid, req.body?.newEmail)));
AdminUsersRouter.delete("/:publicid",            handle((req) => adminUserService.deletarUsuario(req.user, req.params.publicid)));

module.exports = AdminUsersRouter;

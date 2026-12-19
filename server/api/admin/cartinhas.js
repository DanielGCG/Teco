const express = require("express");
const AdminCartinhasRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const cartinhaService = require("../../services/cartinhaService");

const handle = createHandler("Admin Cartinhas", { message: "Erro interno ao gerenciar cartinhas." });

AdminCartinhasRouter.get("/estatisticas",      handle(()    => cartinhaService.obterEstatisticasAdmin()));
AdminCartinhasRouter.get("/usuarios",          handle((req) => cartinhaService.listarUsuariosAdmin(req.query)));
AdminCartinhasRouter.get("/usuario/:publicid", handle((req) => cartinhaService.listarCartinhasUsuarioAdmin(req.params.publicid, req.query)));
AdminCartinhasRouter.delete("/remover",        handle((req) => cartinhaService.removerCartinhasAdmin(req.body?.cartinhaIds)));

module.exports = AdminCartinhasRouter;

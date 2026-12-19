const express = require("express");
const AdminBadgesRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const badgeService = require("../../services/badgeService");

const handle = createHandler("Admin Badges", { error: "Erro interno ao gerenciar badges." });

AdminBadgesRouter.get("/",               handle(()    => badgeService.listarBadges()));
AdminBadgesRouter.get("/user/:publicid", handle((req) => badgeService.listarBadgesUsuario(req.params.publicid)));
AdminBadgesRouter.post("/",              handle((req) => badgeService.criarBadge(req.user.id, req.body)));
AdminBadgesRouter.post("/assign",        handle((req) => badgeService.atribuirBadge(req.user.id, req.body)));
AdminBadgesRouter.post("/unassign",      handle((req) => badgeService.removerBadgeUsuario(req.body)));
AdminBadgesRouter.put("/:publicid",      handle((req) => badgeService.editarBadge(req.params.publicid, req.body)));
AdminBadgesRouter.delete("/:publicid",   handle((req) => badgeService.deletarBadge(req.params.publicid)));

module.exports = AdminBadgesRouter;

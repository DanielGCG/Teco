const express = require("express");
const BadgesRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const badgeService = require("../../services/badgeService");

const handle = createHandler("Badges", { error: "Erro interno ao buscar badges." });

BadgesRouter.get("/user/:publicid", handle((req) => badgeService.listarBadgesUsuario(req.params.publicid)));

module.exports = BadgesRouter;

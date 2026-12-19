const express = require("express");
const RodinhaRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const postService = require("../../services/postService");

const handle = createHandler("Rodinha", { error: "Erro interno na rodinha." });

RodinhaRouter.get("/contacts", handle((req) => postService.listarContatosRodinha(req.user.id)));
RodinhaRouter.post("/",        handle((req) => postService.salvarRodinha(req.user.id, req.body?.selectedPublicIds)));

module.exports = RodinhaRouter;

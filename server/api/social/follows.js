const express = require("express");
const FollowsRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const followService = require("../../services/followService");

const handle = createHandler("Follows", { message: "Erro interno no sistema de amigos." });

FollowsRouter.post("/:publicid",        handle((req) => followService.seguir(req.user, req.params.publicid, req.app.get("io"))));
FollowsRouter.delete("/:publicid",      handle((req) => followService.deixarDeSeguir(req.user.id, req.params.publicid)));
FollowsRouter.get("/status/:publicid",  handle((req) => followService.obterStatus(req.user.id, req.params.publicid)));
FollowsRouter.get("/followers/:publicid", handle((req) => followService.listarSeguidores(req.params.publicid)));
FollowsRouter.get("/following/:publicid", handle((req) => followService.listarSeguindo(req.params.publicid)));
FollowsRouter.get("/friends",           handle((req) => followService.listarAmigos(req.user.id)));
FollowsRouter.get("/friends/:publicid", handle((req) => followService.listarAmigosUsuario(req.params.publicid)));

module.exports = FollowsRouter;

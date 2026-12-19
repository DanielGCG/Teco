const express = require("express");
const PostsRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const postService = require("../../services/postService");

const handle = createHandler("Posts", { error: "Erro interno nos posts." });

PostsRouter.post("/media/ticket",      handle((req) => postService.emitirTicketMidia(req.body)));
PostsRouter.post("/",                  handle((req) => postService.criarPost(req.user, req.body, req.app.get("io"))));
PostsRouter.get("/feed",               handle((req) => postService.obterFeed(req.user.id, req.query)));
PostsRouter.get("/user/:username",     handle((req) => postService.listarPostsUsuario(req.params.username, req.user.id, req.query)));
PostsRouter.get("/:publicid/replies",  handle((req) => postService.listarRespostas(req.params.publicid, req.user.id)));
PostsRouter.post("/:publicid/like",    handle((req) => postService.alternarCurtida(req.params.publicid, req.user, req.app.get("io"))));
PostsRouter.get("/:publicid",          handle((req) => postService.obterPost(req.params.publicid, req.user.id)));
PostsRouter.delete("/:publicid",       handle((req) => postService.deletarPost(req.params.publicid, req.user, req.app.get("io"))));

module.exports = PostsRouter;

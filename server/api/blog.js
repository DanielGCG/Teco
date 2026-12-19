const express = require("express");
const BlogRouter = express.Router();
const { createHandler } = require("../utils/routeHandler");
const blogService = require("../services/blogService");

const handle = createHandler("Blog", { success: false, message: "Erro interno nos blogs." });

BlogRouter.get("/",                   handle((req) => blogService.listarBlogs(req.user, req.query)));
BlogRouter.get("/:publicid",          handle((req) => blogService.obterBlog(req.params.publicid, req.user)));
BlogRouter.post("/",                  handle((req) => blogService.criarBlog(req.user, req.body)));
BlogRouter.put("/:publicid",          handle((req) => blogService.atualizarBlog(req.params.publicid, req.user, req.body)));
BlogRouter.delete("/:publicid",       handle((req) => blogService.deletarBlog(req.params.publicid, req.user)));
BlogRouter.post("/:publicid/applause", handle((req) => blogService.alternarAplauso(req.params.publicid, req.user)));

module.exports = BlogRouter;

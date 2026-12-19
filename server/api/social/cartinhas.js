const express = require("express");
const CartinhasRouter = express.Router();
const validate = require("../../middlewares/validate");
const { createHandler } = require("../../utils/routeHandler");
const cartinhaService = require("../../services/cartinhaService");
const { createCartinhaSchema, updateCartinhaSchema, publicidSchema } = require("../../validators/cartinhas.validator");

const handle = createHandler("Cartinhas", { message: "Erro interno nas cartinhas." });

CartinhasRouter.get("/enviadas",        handle((req) => cartinhaService.listarEnviadas(req.user.id, req.query.page)));
CartinhasRouter.get("/recebidas",       handle((req) => cartinhaService.listarRecebidas(req.user.id, req.query.page)));
CartinhasRouter.get("/favoritas",       handle((req) => cartinhaService.listarFavoritas(req.user.id, req.query.page)));
CartinhasRouter.get("/stamps",          handle(()    => cartinhaService.listarStamps()));
CartinhasRouter.put("/batch/lida",      handle((req) => cartinhaService.marcarLidaEmLote(req.user.id, req.body?.ids, true)));
CartinhasRouter.put("/batch/nao-lida",  handle((req) => cartinhaService.marcarLidaEmLote(req.user.id, req.body?.ids, false)));
CartinhasRouter.delete("/batch/delete", handle((req) => cartinhaService.excluirEmLote(req.user.id, req.body?.ids)));

CartinhasRouter.post("/",                         validate(createCartinhaSchema),                                       handle((req) => cartinhaService.enviarCartinha(req.user, req.body, req.app.get("io"))));
CartinhasRouter.get("/:publicid",                 validate(publicidSchema, "params"),                                   handle((req) => cartinhaService.obterCartinha(req.params.publicid, req.user.id)));
CartinhasRouter.put("/:publicid/lida",            validate(publicidSchema, "params"),                                   handle((req) => cartinhaService.marcarLida(req.params.publicid, req.user.id)));
CartinhasRouter.post("/:publicid/toggle-favorito", validate(publicidSchema, "params"),                                  handle((req) => cartinhaService.alternarFavorito(req.params.publicid, req.user.id)));
CartinhasRouter.put("/:publicid",                 validate(publicidSchema, "params"), validate(updateCartinhaSchema),   handle((req) => cartinhaService.editarCartinha(req.params.publicid, req.user, req.body)));
CartinhasRouter.delete("/:publicid",              validate(publicidSchema, "params"),                                   handle((req) => cartinhaService.excluirCartinha(req.params.publicid, req.user)));

module.exports = CartinhasRouter;

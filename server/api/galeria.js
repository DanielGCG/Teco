const express = require("express");
const GaleriaRouter = express.Router();
const { createHandler } = require("../utils/routeHandler");
const galeriaService = require("../services/galeriaService");

const handle = createHandler("Galeria", { success: false, message: "Erro interno na galeria." });

GaleriaRouter.get("/",                                 handle(()    => galeriaService.listarGalerias()));
GaleriaRouter.post("/",                                handle((req) => galeriaService.criarGaleria(req.user.id, req.body)));
GaleriaRouter.get("/user/:publicid",                   handle((req) => galeriaService.listarGalerias(req.params.publicid)));
GaleriaRouter.get("/:publicid",                        handle((req) => galeriaService.obterGaleria(req.params.publicid)));
GaleriaRouter.patch("/:publicid",                      handle((req) => galeriaService.atualizarGaleria(req.params.publicid, req.user, req.body)));
GaleriaRouter.delete("/:publicid",                     handle((req) => galeriaService.deletarGaleria(req.params.publicid, req.user)));
GaleriaRouter.post("/:publicid/upload-ticket",         handle((req) => galeriaService.emitirTicketUpload(req.params.publicid, req.user, req.body)));
GaleriaRouter.post("/:publicid/upload",                handle((req) => galeriaService.adicionarItem(req.params.publicid, req.user, req.body)));
GaleriaRouter.patch("/:publicid/item/:itemPublicId",   handle((req) => galeriaService.atualizarItem(req.params.publicid, req.params.itemPublicId, req.user, req.body)));
GaleriaRouter.delete("/:publicid/item/:itemPublicId",  handle((req) => galeriaService.removerItem(req.params.publicid, req.params.itemPublicId, req.user)));

module.exports = GaleriaRouter;

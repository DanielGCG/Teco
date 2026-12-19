const express = require("express");
const AdminImagemDoDiaRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const imagemDoDiaService = require("../../services/imagemDoDiaService");

const handle = createHandler("ImagemDoDia Admin", { message: "Erro interno ao gerenciar Imagem do Dia." });

AdminImagemDoDiaRouter.get("/fila",               handle(()    => imagemDoDiaService.listarFila()));
AdminImagemDoDiaRouter.get("/fila/count",         handle(()    => imagemDoDiaService.contarFila()));
AdminImagemDoDiaRouter.post("/next",              handle((req) => imagemDoDiaService.ativarProxima(req.app.get("io"))));
AdminImagemDoDiaRouter.post("/borders",           handle((req) => imagemDoDiaService.adicionarMoldura(req.user.id, req.body)));
AdminImagemDoDiaRouter.delete("/borders/:publicid", handle((req) => imagemDoDiaService.removerMoldura(req.params.publicid)));
AdminImagemDoDiaRouter.delete("/:publicid",       handle((req) => imagemDoDiaService.removerImagem(req.params.publicid)));

module.exports = AdminImagemDoDiaRouter;

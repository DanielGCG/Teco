const express = require("express");
const ImagemDoDiaRouter = express.Router();
const { createHandler } = require("../utils/routeHandler");
const imagemDoDiaService = require("../services/imagemDoDiaService");

const handle = createHandler("ImagemDoDia", { message: "Erro interno na Imagem do Dia." });

ImagemDoDiaRouter.get("/",        handle((req) => imagemDoDiaService.obterAtual(req.app.get("io"))));
ImagemDoDiaRouter.get("/ativas",  handle(()    => imagemDoDiaService.listarAtivas()));
ImagemDoDiaRouter.get("/borders", handle(()    => imagemDoDiaService.listarMolduras()));
ImagemDoDiaRouter.post("/",       handle((req) => imagemDoDiaService.sugerirImagem(req.user, req.body, req.app.get("io"))));

module.exports = ImagemDoDiaRouter;

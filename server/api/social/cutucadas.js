const express = require("express");
const CutucadasRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const cutucarService = require("../../services/cutucarService");

const handle = createHandler("Cutucar", { success: false, error: "Erro interno nas cutucadas." });

CutucadasRouter.post("/poke",     handle((req) => cutucarService.cutucarUsuario(req.user.id, req.body, req.app.get("io"))));
CutucadasRouter.post("/poke-all", handle((req) => cutucarService.cutucarGeral(req.user.id, req.body, req.app.get("io"))));
CutucadasRouter.get("/history",   handle((req) => cutucarService.listarHistorico(req.query.page)));

module.exports = CutucadasRouter;

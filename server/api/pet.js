const express = require("express");
const PetRouter = express.Router();
const { createHandler } = require("../utils/routeHandler");
const petService = require("../services/petService");

const handle = createHandler("Pet", { erro: "Erro interno no BoteGotchi." });

PetRouter.get("/",                    handle((req) => petService.obterPet(req.user.id, req.systemConfig)));
PetRouter.post("/",                   handle((req) => petService.adotarPet(req.user.id, req.body, req.systemConfig)));
PetRouter.put("/",                    handle((req) => petService.editarPet(req.user.id, req.body, req.systemConfig)));
PetRouter.post("/resgatar",           handle((req) => petService.resgatarPacoteDiario(req.user.id, req.systemConfig)));
PetRouter.post("/resgatar-extra",     handle((req) => petService.resgatarPresenteExtra(req.user.id, req.systemConfig)));
PetRouter.post("/usar-item/:publicid", handle((req) => petService.usarItem(req.user.id, req.params.publicid, req.systemConfig)));
PetRouter.post("/dormir",             handle((req) => petService.alternarSono(req.user.id, req.systemConfig)));
PetRouter.get("/cemiterio",           handle((req) => petService.listarCemiterio(req.systemConfig)));

module.exports = PetRouter;

const express = require("express");
const AdminPetRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const petService = require("../../services/petService");

const handle = createHandler("Admin Pet", { erro: "Erro interno ao gerenciar BoteGotchi." });

AdminPetRouter.get("/pets",               handle((req) => petService.listarPetsAdmin(req.systemConfig)));
AdminPetRouter.get("/itens",              handle(()    => petService.listarItensAdmin()));
AdminPetRouter.post("/itens",             handle((req) => petService.salvarItemAdmin(req.body)));
AdminPetRouter.delete("/itens/:publicid", handle((req) => petService.deletarItemAdmin(req.params.publicid)));
AdminPetRouter.get("/pacote",             handle((req) => petService.obterPacoteAdmin(req.systemConfig)));
AdminPetRouter.post("/pacote",            handle((req) => petService.salvarPacoteAdmin(req.body?.itens)));
AdminPetRouter.get("/falas",              handle((req) => petService.obterFalasAdmin(req.systemConfig)));
AdminPetRouter.post("/falas",             handle((req) => petService.salvarFalasAdmin(req.body?.falas)));
AdminPetRouter.post("/presente-extra",    handle((req) => petService.liberarPresenteExtraAdmin(req.body, req.app.get("io"))));

module.exports = AdminPetRouter;

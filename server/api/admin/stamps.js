const express = require("express");
const AdminStampsRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const cartinhaService = require("../../services/cartinhaService");

const handle = createHandler("Admin Stamps", { message: "Erro interno ao gerenciar selos." });

AdminStampsRouter.get("/",            handle(()    => cartinhaService.listarStamps()));
AdminStampsRouter.post("/",           handle((req) => cartinhaService.criarStamp(req.body)));
AdminStampsRouter.delete("/:publicid", handle((req) => cartinhaService.deletarStamp(req.params.publicid)));

module.exports = AdminStampsRouter;

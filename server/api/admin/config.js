const express = require("express");
const AdminConfigRouter = express.Router();
const { authMiddleware } = require("../../middlewares/authMiddleware");
const { createHandler } = require("../../utils/routeHandler");
const configService = require("../../services/configService");

const requireDono = authMiddleware(1);
const requireAdmin = authMiddleware(5);
const handle = createHandler("Admin Config", { message: "Erro interno nas configurações." });

AdminConfigRouter.get("/",                requireAdmin, handle(()    => configService.listarConfigs()));
AdminConfigRouter.get("/legal-document",  requireDono,  handle(()    => configService.obterDocumentoLegal()));
AdminConfigRouter.post("/legal-document", requireDono,  handle((req) => configService.salvarDocumentoLegal(req.body)));
AdminConfigRouter.post("/sync-files",     requireAdmin, handle(()    => configService.sincronizarArquivos()));
AdminConfigRouter.get("/:key",                          handle((req) => configService.obterConfig(req.params.key, req.user.roleId)));
AdminConfigRouter.post("/",                             handle((req) => configService.salvarConfig(req.user.roleId, req.body)));

module.exports = AdminConfigRouter;

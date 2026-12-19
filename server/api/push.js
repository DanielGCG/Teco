const express = require("express");
const PushRouter = express.Router();
const { createHandler } = require("../utils/routeHandler");
const notificationService = require("../services/notificationService");

const handle = createHandler("Push", { error: "Erro interno no serviço de push." });

PushRouter.get("/vapidPublicKey", handle(()    => notificationService.obterChavePublicaVapid()));
PushRouter.post("/subscribe",     handle((req) => notificationService.inscreverPush(req.user.id, req.body)));
PushRouter.post("/unsubscribe",   handle((req) => notificationService.desinscreverPush(req.user.id, req.body?.endpoint)));

module.exports = PushRouter;

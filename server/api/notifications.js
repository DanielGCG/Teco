const express = require("express");
const NotificationsRouter = express.Router();
const { createHandler } = require("../utils/routeHandler");
const notificationService = require("../services/notificationService");

const handle = createHandler("Notifications", { message: "Erro interno nas notificações." });

NotificationsRouter.get("/",                 handle((req) => notificationService.listarNotificacoes(req.user.id, req.query)));
NotificationsRouter.get("/count",            handle((req) => notificationService.contarNaoLidas(req.user.id)));
NotificationsRouter.get("/:publicid/unread", handle((req) => notificationService.estaNaoLida(req.params.publicid, req.user.id)));
NotificationsRouter.put("/read-all",         handle((req) => notificationService.marcarTodasLidas(req.user.id, req.app.get("io"))));
NotificationsRouter.put("/:publicid/read",   handle((req) => notificationService.marcarLida(req.params.publicid, req.user.id, req.app.get("io"))));
NotificationsRouter.delete("/:publicid",     handle((req) => notificationService.deletarNotificacao(req.params.publicid, req.user.id)));

module.exports = NotificationsRouter;

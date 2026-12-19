const express = require("express");
const AdminNotificationsRouter = express.Router();
const { createHandler } = require("../../utils/routeHandler");
const notificationService = require("../../services/notificationService");

const handle = createHandler("Admin Notifications", { error: "Erro interno ao processar e enviar a notificação." });

AdminNotificationsRouter.post("/send", handle((req) => notificationService.enviarNotificacaoAdmin(req.body, req.app.get("io"))));

module.exports = AdminNotificationsRouter;

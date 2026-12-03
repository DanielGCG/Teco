const express = require("express");
const AdminRouter = express.Router();
const { authMiddleware } = require("../../middlewares/authMiddleware");

// Importar todos os roteadores administrativos
const AdminUsersRouter = require("./users");
const AdminCartinhasRouter = require("./cartinhas");
const AdminStampsRouter = require("./stamps");
const AdminImagemDoDiaRouter = require("./imagemdodia");
const AdminBadgesRouter = require("./badges");
const AdminConfigRouter = require("./config");
const AdminPetRouter = require("./pet");
const AdminNotificationsRouter = require("./notifications");

const requireAdmin = authMiddleware(5);
const requireMod = authMiddleware(10);

// Rotas exclusivas para Administradores (5) ou superior
AdminRouter.use("/users", requireAdmin, AdminUsersRouter);
AdminRouter.use("/stamps", requireAdmin, AdminStampsRouter);
AdminRouter.use("/pet", requireAdmin, AdminPetRouter);

// Config aplica permissões granulares internamente (Dono=1 para legal-document, Mod=10 para marquee/carrossel, Admin=5 para demais)
AdminRouter.use("/config", requireMod, AdminConfigRouter);

// Rotas permitidas para Moderadores (10)
AdminRouter.use("/badges", requireMod, AdminBadgesRouter);
AdminRouter.use("/cartinhas", requireMod, AdminCartinhasRouter);
AdminRouter.use("/imagemdodia", requireMod, AdminImagemDoDiaRouter);
AdminRouter.use("/notifications", requireMod, AdminNotificationsRouter);

module.exports = AdminRouter;
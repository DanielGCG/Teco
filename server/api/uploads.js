const express = require("express");
const UploadsRouter = express.Router();
const { createHandler } = require("../utils/routeHandler");
const uploadService = require("../services/uploadService");

const handle = createHandler("Uploads", { success: false, error: "Erro ao emitir ticket de upload." });

UploadsRouter.post("/ticket", handle((req) => uploadService.emitirTicketUpload(req.user, req.body)));

module.exports = UploadsRouter;

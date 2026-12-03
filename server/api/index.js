const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middlewares/authMiddleware');

const UsersRouter = require("./social/users");
const GotchiRouter = require("./pet");
const CartinhasRouter = require("./social/cartinhas");
const AdminRouter = require("./admin/index");
const WatchlistRouter = require("./watchlist");
const NotificationsRouter = require("./notifications");
const FollowsRouter = require("./social/follows");
const PostsRouter = require("./social/posts");
const RodinhaRouter = require("./social/rodinha");
const ImagemDoDiaRouter = require("./imagemdodia");
const GaleriaRouter = require("./galeria");
const BadgesRouter = require("./social/badges");
const CutucadasRouter = require("./social/cutucadas");
const BlogRouter = require("./blog");
const UploadsRouter = require("./uploads");
const PushRouter = require("./push");

// Rotas de usuários (tem rotas públicas e protegidas dentro)
router.use("/users", UsersRouter);

// Todas as rotas abaixo exigem autenticação (roleId <= 20)
router.use(authMiddleware(20));
router.use("/posts", PostsRouter);
router.use("/rodinha", RodinhaRouter);
router.use("/badges", BadgesRouter);
router.use("/notifications", NotificationsRouter);
router.use("/cutucadas", CutucadasRouter);
router.use("/follows", FollowsRouter);
router.use("/cartinhas", CartinhasRouter);
router.use("/watchlist", WatchlistRouter);
router.use("/imagemdodia", ImagemDoDiaRouter);
router.use("/galeria", GaleriaRouter);
router.use("/blog", BlogRouter);
router.use("/uploads", UploadsRouter);
router.use("/pet", GotchiRouter);
router.use("/push", PushRouter);
// Permissões granulares (Dono=1, Admin=5, Mod=10) são aplicadas em server/api/admin/index.js
router.use("/admin", authMiddleware(10), AdminRouter);

module.exports = router;

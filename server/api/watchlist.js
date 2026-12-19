const express = require("express");
const WatchlistRouter = express.Router();
const validate = require("../middlewares/validate");
const { createHandler } = require("../utils/routeHandler");
const watchlistService = require("../services/watchlistService");
const {
  searchMoviesSchema,
  uploadMovieSchema,
  deleteMovieSchema,
  updateMovieStatusSchema
} = require("../validators/watchlist.validator");

const handle = createHandler("Watchlist", { success: false, message: "Erro interno na Watchlist." });

WatchlistRouter.get("/watchlistsearch-movies",   validate(searchMoviesSchema, "query"), handle((req) => watchlistService.buscarNoTmdb(req.query.query)));
WatchlistRouter.get("/watchlistdownload-movies",                                        handle(()    => watchlistService.listarFilmes()));
WatchlistRouter.post("/watchlistupload-movies",  validate(uploadMovieSchema),           handle((req) => watchlistService.adicionarFilme(req.user, req.body)));
WatchlistRouter.patch("/watchlistupdate-status", validate(updateMovieStatusSchema),     handle((req) => watchlistService.atualizarStatus(req.body)));
WatchlistRouter.delete("/watchlistdelete-movie", validate(deleteMovieSchema, "query"),  handle((req) => watchlistService.removerFilme(req.query.publicid)));

module.exports = WatchlistRouter;

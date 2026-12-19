const { Filme, User } = require("../models");

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_LANGUAGE = "pt-BR";
const TMDB_RESULT_LIMIT = 8;

const REQUESTER_INCLUDE = [{
  model: User,
  as: "requester",
  attributes: ["username", "publicid"],
  required: false
}];

async function buscarNoTmdb(query) {
  const normalized = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const url = `${TMDB_BASE_URL}/search/multi?api_key=${process.env.TMDB_APIKEY}&query=${encodeURIComponent(normalized)}&language=${TMDB_LANGUAGE}`;
  const response = await fetch(url);
  const data = await response.json();

  const results = (data.results || [])
    .filter(item => item.media_type === "movie" || item.media_type === "tv")
    .slice(0, TMDB_RESULT_LIMIT);

  if (!results.length) {
    return { status: 404, body: { message: "Nenhum filme ou série encontrado" } };
  }
  return { status: 200, body: results };
}

async function listarFilmes() {
  const filmes = await Filme.findAll({
    attributes: { exclude: ["id"] },
    include: REQUESTER_INCLUDE,
    order: [["watchedat", "DESC"]]
  });
  return { status: 200, body: filmes };
}

async function adicionarFilme(user, dados) {
  const {
    title, overview, popularity, type, originallang,
    posterurl, backdropurl, releasedate, voteaverage, votecount
  } = dados;

  const movie = await Filme.create({
    title,
    overview: overview || "",
    popularity: popularity || 0,
    type,
    originallang: originallang || "",
    posterurl: posterurl || "",
    backdropurl: backdropurl || "",
    releasedate,
    voteaverage: voteaverage || 0,
    votecount: votecount || 0,
    createdbyUserId: user.id
  });

  const saved = movie.toJSON();
  delete saved.id;
  saved.requester = { username: user.username, publicid: user.publicid };

  return {
    status: 200,
    body: { success: true, message: "Filme/série adicionado com sucesso", saved }
  };
}

async function atualizarStatus({ publicid, watched, custom_rating, watchedat }) {
  const movie = await Filme.findOne({ where: { publicid } });
  if (!movie) {
    return { status: 404, body: { success: false, message: "Filme/série não encontrado" } };
  }

  if (watched !== undefined) {
    movie.iswatched = watched;
    if (!watched) movie.watchedat = null;
    else if (watchedat === undefined) movie.watchedat = movie.watchedat || new Date();
  }

  if (watchedat !== undefined) {
    if (watchedat) {
      const parsed = new Date(`${watchedat}T12:00:00`);
      if (isNaN(parsed.getTime())) {
        return { status: 400, body: { success: false, message: "Data inválida" } };
      }
      movie.watchedat = parsed;
    } else {
      movie.watchedat = null;
    }
  }

  if (custom_rating !== undefined) movie.voteboteco = custom_rating;

  await movie.save();
  return { status: 200, body: { success: true, message: "Status atualizado com sucesso", movie } };
}

async function removerFilme(publicid) {
  const removed = await Filme.destroy({ where: { publicid } });
  if (!removed) {
    return { status: 404, body: { success: false, message: "Filme/série não encontrado" } };
  }
  return { status: 200, body: { success: true, message: "Filme/série removido com sucesso" } };
}

module.exports = {
  buscarNoTmdb,
  listarFilmes,
  adicionarFilme,
  atualizarStatus,
  removerFilme
};

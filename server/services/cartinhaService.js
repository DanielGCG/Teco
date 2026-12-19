const { Op, fn, col, literal } = require("sequelize");
const { Cartinha, User, Stamp } = require("../models");
const { createNotification } = require("./notificationService");
const { sanitizeImageUrl } = require("../utils/sanitize");

const USER_ATTRS = ["publicid", "username", "profileimage"];
const ANONIMO = { publicid: "anonimo", username: "Anônimo", profileimage: "/images/default-avatar.webp" };
const PAGE_LIMIT = 20;

const mascararAnonimo = (carta) => {
  const obj = typeof carta.toJSON === "function" ? carta.toJSON() : { ...carta };
  if (obj.isanonymous) {
    obj.remetente = { ...ANONIMO };
    delete obj.senderUserId;
  }
  return obj;
};

function agruparPorUsuario(cartinhas, getPeer) {
  const mapa = {};
  for (const carta of cartinhas) {
    const peer = getPeer(carta);
    if (!mapa[peer.publicid]) {
      mapa[peer.publicid] = {
        userId: peer.publicid,
        username: peer.username,
        profileimage: peer.profileimage,
        cartinhas: []
      };
    }
    mapa[peer.publicid].cartinhas.push(carta);
  }
  return Object.values(mapa);
}

// ==================== Listagens ====================

async function listarEnviadas(userId, pageParam) {
  const page = Math.max(1, parseInt(pageParam, 10) || 1);
  const { count, rows } = await Cartinha.findAndCountAll({
    where: { senderUserId: userId },
    attributes: { exclude: ["body"] },
    include: [{ model: User, as: "destinatario", attributes: USER_ATTRS }],
    order: [["createdat", "DESC"]],
    limit: PAGE_LIMIT,
    offset: (page - 1) * PAGE_LIMIT
  });

  return {
    status: 200,
    body: {
      data: agruparPorUsuario(rows, c => c.destinatario),
      total: count,
      page,
      totalPages: Math.ceil(count / PAGE_LIMIT)
    }
  };
}

async function listarRecebidas(userId, pageParam) {
  const page = Math.max(1, parseInt(pageParam, 10) || 1);
  const { count, rows } = await Cartinha.findAndCountAll({
    where: { recipientUserId: userId },
    attributes: { exclude: ["body"] },
    include: [{ model: User, as: "remetente", attributes: USER_ATTRS }],
    order: [["createdat", "DESC"]],
    limit: PAGE_LIMIT,
    offset: (page - 1) * PAGE_LIMIT
  });

  const mascaradas = rows.map(mascararAnonimo);
  return {
    status: 200,
    body: {
      data: agruparPorUsuario(mascaradas, c => c.remetente),
      total: count,
      page,
      totalPages: Math.ceil(count / PAGE_LIMIT)
    }
  };
}

async function listarFavoritas(userId, pageParam) {
  const page = Math.max(1, parseInt(pageParam, 10) || 1);
  const { count, rows } = await Cartinha.findAndCountAll({
    where: { recipientUserId: userId, isfavorited: true },
    attributes: { exclude: ["body"] },
    include: [{ model: User, as: "remetente", attributes: USER_ATTRS }],
    order: [["favoritedat", "DESC"]],
    limit: PAGE_LIMIT,
    offset: (page - 1) * PAGE_LIMIT
  });

  return {
    status: 200,
    body: {
      data: rows.map(mascararAnonimo),
      total: count,
      page,
      totalPages: Math.ceil(count / PAGE_LIMIT)
    }
  };
}

async function listarStamps() {
  const stamps = await Stamp.findAll({ order: [["createdat", "DESC"]] });
  return { status: 200, body: stamps };
}

async function criarStamp({ name, image_url } = {}) {
  if (!name) return { status: 400, body: { message: "Nome do selo é obrigatório" } };
  if (!image_url) return { status: 400, body: { message: "Imagem é obrigatória" } };
  const stamp = await Stamp.create({ name, image_url });
  return { status: 201, body: stamp };
}

async function deletarStamp(publicid) {
  const deleted = await Stamp.destroy({ where: { publicid } });
  if (!deleted) return { status: 404, body: { message: "Selo não encontrado" } };
  return { status: 200, body: { message: "Selo deletado com sucesso" } };
}

// ==================== Ações em Lote ====================

async function marcarLidaEmLote(userId, ids, isread) {
  if (!Array.isArray(ids) || !ids.length) return { status: 400, body: { message: "Nenhum id fornecido" } };
  await Cartinha.update({ isread }, { where: { publicid: { [Op.in]: ids }, recipientUserId: userId } });
  return { status: 200, body: { message: isread ? "Cartinhas marcadas como lida" : "Cartinhas marcadas como não lida" } };
}

async function excluirEmLote(userId, ids) {
  if (!Array.isArray(ids) || !ids.length) return { status: 400, body: { message: "Nenhum id fornecido" } };
  await Cartinha.destroy({
    where: {
      publicid: { [Op.in]: ids },
      [Op.or]: [{ senderUserId: userId }, { recipientUserId: userId }]
    }
  });
  return { status: 200, body: { message: "Cartinhas excluídas com sucesso" } };
}

// ==================== Cartinha Individual ====================

async function obterCartinha(publicid, userId) {
  const cartinha = await Cartinha.findOne({
    where: { publicid },
    include: [
      { model: User, as: "remetente", attributes: USER_ATTRS },
      { model: User, as: "destinatario", attributes: ["publicid", "username"] }
    ]
  });
  if (!cartinha) return { status: 404, body: { message: "Cartinha não encontrada" } };

  const isParticipant = cartinha.senderUserId === userId || cartinha.recipientUserId === userId;
  if (!isParticipant) return { status: 403, body: { message: "Acesso negado a esta cartinha" } };

  const body = cartinha.isanonymous && cartinha.senderUserId !== userId ? mascararAnonimo(cartinha) : cartinha;
  return { status: 200, body };
}

async function enviarCartinha(user, { recipientusername, title, body, isanonymous, stampUrl }, io = null) {
  const destinatario = await User.findOne({ where: { username: recipientusername }, attributes: ["id"] });
  if (!destinatario) return { status: 404, body: { message: "Destinatário não encontrado" } };
  if (destinatario.id === user.id) return { status: 400, body: { message: "Você não pode enviar uma cartinha para si mesmo" } };

  const safeStampUrl = sanitizeImageUrl(stampUrl);
  const cartinha = await Cartinha.create({
    senderUserId: user.id,
    recipientUserId: destinatario.id,
    title,
    body,
    stampUrl: safeStampUrl,
    isanonymous: Boolean(isanonymous)
  });

  await createNotification({
    userId: destinatario.id,
    type: "info",
    title: "Nova cartinha",
    body: isanonymous ? "Alguém te enviou uma cartinha anônima" : `${user.username} te enviou uma cartinha`,
    image: safeStampUrl,
    link: "/cartinhas/recebidas",
    io,
    socketType: "cartinha"
  });

  return { status: 201, body: { message: "Cartinha enviada com sucesso", cartinhaPublicId: cartinha.publicid } };
}

async function marcarLida(publicid, userId) {
  const cartinha = await Cartinha.findOne({ where: { publicid } });
  if (!cartinha) return { status: 404, body: { message: "Cartinha não encontrada" } };
  if (cartinha.recipientUserId !== userId) return { status: 403, body: { message: "Apenas o destinatário pode marcar como lida" } };

  if (!cartinha.isread) await cartinha.update({ isread: true });
  return { status: 200, body: { message: "Cartinha marcada como lida" } };
}

async function alternarFavorito(publicid, userId) {
  const cartinha = await Cartinha.findOne({ where: { publicid } });
  if (!cartinha) return { status: 404, body: { message: "Cartinha não encontrada" } };
  if (cartinha.recipientUserId !== userId) return { status: 403, body: { message: "Acesso negado" } };

  const isfavorited = !cartinha.isfavorited;
  await cartinha.update({ isfavorited });
  return { status: 200, body: { message: isfavorited ? "Favoritada" : "Removida dos favoritos", isfavorited } };
}

async function editarCartinha(publicid, user, { title, body }) {
  const cartinha = await Cartinha.findOne({ where: { publicid } });
  if (!cartinha) return { status: 404, body: { message: "Cartinha não encontrada" } };
  if (cartinha.senderUserId !== user.id && user.roleId > 10) return { status: 403, body: { message: "Permissão negada" } };
  if (cartinha.isread && user.roleId > 10) return { status: 403, body: { message: "Não é possível editar cartinhas lidas" } };

  await cartinha.update({ title, body });
  return { status: 200, body: { message: "Cartinha editada com sucesso" } };
}

async function excluirCartinha(publicid, user) {
  const cartinha = await Cartinha.findOne({ where: { publicid } });
  if (!cartinha) return { status: 404, body: { message: "Cartinha não encontrada" } };

  const hasAccess = user.roleId <= 10 || cartinha.senderUserId === user.id || cartinha.recipientUserId === user.id;
  if (!hasAccess) return { status: 403, body: { message: "Permissão negada" } };

  await cartinha.destroy();
  return { status: 200, body: { message: "Cartinha excluída com sucesso" } };
}

// ==================== Administração ====================

function filtroStatusCartinha(status) {
  if (status === "naolida") return { isread: false };
  if (status === "lida") return { isread: true };
  if (status === "favorita") return { isfavorited: true };
  return {};
}

async function obterEstatisticasAdmin() {
  const [total, naolidas, lidas, favoritas] = await Promise.all([
    Cartinha.count(),
    Cartinha.count({ where: { isread: false } }),
    Cartinha.count({ where: { isread: true } }),
    Cartinha.count({ where: { isfavorited: true } })
  ]);
  return { status: 200, body: { total, naolidas, lidas, favoritas } };
}

async function listarUsuariosAdmin(query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));

  const userWhere = {};
  if (query.usuario) userWhere.publicid = query.usuario;
  if (query.search && query.search.trim()) userWhere.username = { [Op.like]: `%${query.search}%` };

  const { rows, count } = await User.findAndCountAll({
    where: userWhere,
    attributes: [
      "publicid",
      "username",
      "profileimage",
      [fn("COUNT", col("cartinhas_recebidas.id")), "totalcartinhas"],
      [literal("SUM(CASE WHEN cartinhas_recebidas.isread = FALSE THEN 1 ELSE 0 END)"), "naolidas"],
      [literal("SUM(CASE WHEN cartinhas_recebidas.isread = TRUE THEN 1 ELSE 0 END)"), "lidas"],
      [literal("SUM(CASE WHEN cartinhas_recebidas.isfavorited = TRUE THEN 1 ELSE 0 END)"), "favoritas"]
    ],
    include: [{
      model: Cartinha,
      as: "cartinhas_recebidas",
      attributes: [],
      where: filtroStatusCartinha(query.status),
      required: true
    }],
    group: ["User.id"],
    order: [[literal("totalcartinhas"), "DESC"]],
    limit,
    offset: (page - 1) * limit,
    subQuery: false
  });

  const totalItems = Array.isArray(count) ? count.length : count;
  return {
    status: 200,
    body: { usuarios: rows, totalItems, currentPage: page, totalPages: Math.ceil(totalItems / limit) }
  };
}

async function listarCartinhasUsuarioAdmin(publicid, query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 15));

  const user = await User.findOne({ where: { publicid }, attributes: ["id"] });
  if (!user) return { status: 404, body: { message: "Usuário não encontrado" } };

  const { count, rows } = await Cartinha.findAndCountAll({
    where: { recipientUserId: user.id, ...filtroStatusCartinha(query.status) },
    attributes: { exclude: ["body"] },
    include: [
      { model: User, as: "remetente", attributes: ["username", "publicid"] },
      { model: User, as: "destinatario", attributes: ["username", "publicid"] }
    ],
    order: [["createdat", "DESC"]],
    limit,
    offset: (page - 1) * limit
  });

  const cartinhas = rows.map(r => ({ ...r.toJSON(), title: "[Conteúdo privado]" }));
  return {
    status: 200,
    body: { cartinhas, totalItems: count, currentPage: page, totalPages: Math.ceil(count / limit) }
  };
}

async function removerCartinhasAdmin(cartinhaIds) {
  if (!Array.isArray(cartinhaIds)) return { status: 400, body: { message: "IDs inválidos" } };
  const removidas = await Cartinha.destroy({ where: { publicid: { [Op.in]: cartinhaIds } } });
  return { status: 200, body: { message: "Cartinhas removidas", removidas } };
}

module.exports = {
  listarEnviadas,
  listarRecebidas,
  listarFavoritas,
  listarStamps,
  criarStamp,
  deletarStamp,
  marcarLidaEmLote,
  excluirEmLote,
  obterCartinha,
  enviarCartinha,
  marcarLida,
  alternarFavorito,
  editarCartinha,
  excluirCartinha,
  obterEstatisticasAdmin,
  listarUsuariosAdmin,
  listarCartinhasUsuarioAdmin,
  removerCartinhasAdmin
};

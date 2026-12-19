const { Op } = require("sequelize");
const { User, Cutucada, sequelize } = require("../models");
const { createNotification, createBulkNotifications, temAssinaturaPushAtiva } = require("./notificationService");

const PUSH_REQUIRED_ERROR = {
  status: 403,
  body: {
    success: false,
    code: "PUSH_REQUIRED",
    error: "Ative as notificações push neste navegador para poder cutucar outras pessoas"
  }
};

const limparMensagem = (msg) => (typeof msg === "string" ? msg.trim().slice(0, 200) || null : null);

async function cutucarUsuario(senderId, { targetUserId, message, pushEndpoint } = {}, io = null) {
  if (!(await temAssinaturaPushAtiva(senderId, pushEndpoint))) return PUSH_REQUIRED_ERROR;
  if (!targetUserId) return { status: 400, body: { success: false, error: "Usuário alvo não especificado" } };

  const targetUser = await User.findOne({ where: { publicid: targetUserId }, attributes: ["id"] });
  if (!targetUser) return { status: 404, body: { success: false, error: "Usuário não encontrado" } };

  // Atualiza o saldo de forma atômica para evitar race condition
  const tx = await sequelize.transaction(async (t) => {
    const sender = await User.findByPk(senderId, { lock: t.LOCK.UPDATE, transaction: t });
    if (!sender) return { status: 404, error: "Usuário logado não encontrado" };

    const { remainingNormalCutucadas } = sender.getCutucadasStatus();
    if (remainingNormalCutucadas === 20 && sender.cutucadasRestantes !== 20) {
      sender.lastCutucadaReset = new Date();
    }
    if (remainingNormalCutucadas <= 0) {
      return { status: 429, error: "Você atingiu o limite de 20 cutucadas por hora" };
    }

    sender.cutucadasRestantes = remainingNormalCutucadas - 1;
    await sender.save({ transaction: t });
    return { status: 200, remaining: sender.cutucadasRestantes };
  });

  if (tx.status !== 200) return { status: tx.status, body: { success: false, error: tx.error } };

  const cleanMsg = limparMensagem(message);
  await Cutucada.create({ senderUserId: senderId, targetUserId: targetUser.id, message: cleanMsg, isGlobal: false });

  await createNotification({
    userId: targetUser.id,
    type: "cutucado",
    title: "Alguém te cutucou!",
    body: cleanMsg || "",
    link: "/cutucar",
    io,
    ttl: 3600
  });

  return { status: 200, body: { success: true, message: "Cutucada enviada com sucesso!", remaining: tx.remaining } };
}

async function cutucarGeral(senderId, { message, pushEndpoint } = {}, io = null) {
  if (!(await temAssinaturaPushAtiva(senderId, pushEndpoint))) return PUSH_REQUIRED_ERROR;

  const tx = await sequelize.transaction(async (t) => {
    const sender = await User.findByPk(senderId, { lock: t.LOCK.UPDATE, transaction: t });
    if (!sender) return { status: 404, error: "Usuário logado não encontrado" };

    if (sender.getCutucadasStatus().remainingGlobalCutucadas <= 0) {
      return { status: 429, error: "Você já deu sua cutucada geral nesta hora. Tente novamente mais tarde!" };
    }

    sender.lastCutucadaGeral = new Date();
    await sender.save({ transaction: t });
    return { status: 200 };
  });

  if (tx.status !== 200) return { status: tx.status, body: { success: false, error: tx.error } };

  const cleanMsg = limparMensagem(message);
  await Cutucada.create({ senderUserId: senderId, targetUserId: null, message: cleanMsg, isGlobal: true });

  const users = await User.findAll({ where: { id: { [Op.ne]: senderId } }, attributes: ["id"] });
  await createBulkNotifications(users.map((u) => u.id), {
    type: "cutucado",
    title: "Alguém cutucou geral!",
    body: cleanMsg || "Geral foi cutucado!",
    link: "/cutucar",
    io,
    tag: "cutucada-geral",
    ttl: 3600
  });

  return { status: 200, body: { success: true, message: "Cutucada geral enviada com sucesso!" } };
}

async function listarHistorico(pageParam) {
  const page = Math.max(1, parseInt(pageParam, 10) || 1);
  const limit = 20;
  const offset = (page - 1) * limit;

  const { count, rows } = await Cutucada.findAndCountAll({
    attributes: ["id", "message", "isGlobal", "createdAt"],
    include: [{ model: User, as: "target", attributes: ["username"] }],
    order: [["createdAt", "DESC"]],
    limit,
    offset
  });

  return { status: 200, body: { success: true, data: rows, hasMore: offset + rows.length < count } };
}

module.exports = {
  cutucarUsuario,
  cutucarGeral,
  listarHistorico
};

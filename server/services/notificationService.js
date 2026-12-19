const { Op } = require("sequelize");
const { Notification, User, PushSubscription } = require("../models");
const { isPushConfigured, publicVapidKey, sendPushToSubscriptions } = require("../utils/webpush");
const { isUserOnline } = require("../routes/socket");

function emitirLeitura(io, userId, payload) {
  if (io) io.to(`user_${userId}`).emit("notificationsRead", payload);
}

async function sendPushIfOffline(userId, payload, opts = {}) {
  if (!isPushConfigured || !userId || isUserOnline(userId)) return;
  try {
    const subs = await PushSubscription.findAll({ where: { userId } });
    await sendPushToSubscriptions(subs, payload, opts);
  } catch (err) {
    console.error("[Notifications] Erro ao enviar push:", err);
  }
}

async function createNotification({ userId, type, title, body, link = null, io = null, socketType = null, image = null, tag = null, ttl = undefined, dedupe = false }) {
  try {
    if (dedupe) {
      const existing = await Notification.findOne({
        where: { targetUserId: userId, link: link || null, body, readat: null },
        attributes: ["id"]
      });
      if (existing) return existing.id;
    }

    const notification = await Notification.create({ targetUserId: userId, type, title, body, link });
    const finalSocketType = socketType || type;

    if (isUserOnline(userId)) {
      if (io) io.to(`user_${userId}`).emit("newNotification", { type: finalSocketType });
    } else {
      await sendPushIfOffline(userId, {
        notificationId: notification.publicid,
        tag: tag || notification.publicid,
        title,
        body,
        icon: "/images/Teco.webp",
        image: image || null,
        url: link || "/"
      }, { topic: tag || undefined, ...(ttl ? { ttl } : {}) });
    }

    return notification.id;
  } catch (err) {
    console.error("[Notifications] Erro ao criar:", err);
    return null;
  }
}

async function createBulkNotifications(userIds, { type, title, body, link = null, io = null, socketType = null, tag = null, ttl = undefined }) {
  if (!Array.isArray(userIds) || !userIds.length) return;
  const finalSocketType = socketType || type;

  await Notification.bulkCreate(userIds.map((userId) => ({
    targetUserId: userId,
    type,
    title,
    body,
    link: link || null
  })));

  const offlineIds = [];
  for (const userId of userIds) {
    if (isUserOnline(userId)) {
      if (io) io.to(`user_${userId}`).emit("newNotification", { type: finalSocketType });
    } else {
      offlineIds.push(userId);
    }
  }

  if (isPushConfigured && offlineIds.length) {
    const subs = await PushSubscription.findAll({ where: { userId: { [Op.in]: offlineIds } } });
    const payload = JSON.stringify({ title, body, tag: tag || type, icon: "/images/Teco.webp", url: link || "/" });
    await sendPushToSubscriptions(subs, payload, { topic: tag || type, ...(ttl ? { ttl } : {}) });
  }
}

async function listarNotificacoes(userId, query = {}) {
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const unreadOnly = query.unread === "true";

  if (unreadOnly) {
    const { count, rows } = await Notification.findAndCountAll({
      where: { targetUserId: userId, readat: null },
      order: [["createdat", "DESC"]],
      limit,
      offset: (page - 1) * limit
    });
    return { status: 200, body: { success: true, notifications: rows, total: count, page, limit } };
  }

  const [total, unreadNotifs, readNotifs] = await Promise.all([
    Notification.count({ where: { targetUserId: userId } }),
    Notification.findAll({ where: { targetUserId: userId, readat: null }, order: [["createdat", "DESC"]] }),
    Notification.findAll({ where: { targetUserId: userId, readat: { [Op.ne]: null } }, order: [["createdat", "DESC"]], limit: 5 })
  ]);

  return {
    status: 200,
    body: { success: true, notifications: [...unreadNotifs, ...readNotifs].slice(0, limit), total, page, limit }
  };
}

async function contarNaoLidas(userId) {
  const count = await Notification.count({ where: { targetUserId: userId, readat: null } });
  return { status: 200, body: { success: true, count } };
}

async function estaNaoLida(publicid, userId) {
  const notif = await Notification.findOne({
    where: { publicid, targetUserId: userId, readat: null },
    attributes: ["id"]
  });
  return { status: 200, body: { unread: Boolean(notif) } };
}

async function marcarLida(publicid, userId, io = null) {
  const notification = await Notification.findOne({ where: { publicid, targetUserId: userId } });
  if (!notification) return { status: 404, body: { message: "Notificação não encontrada" } };

  await notification.update({ readat: new Date() });
  emitirLeitura(io, userId, { publicid });
  return { status: 200, body: { success: true, message: "Notificação marcada como lida" } };
}

async function marcarTodasLidas(userId, io = null) {
  await Notification.update({ readat: new Date() }, { where: { targetUserId: userId, readat: null } });
  emitirLeitura(io, userId, { all: true });
  return { status: 200, body: { success: true, message: "Todas as notificações foram marcadas como lidas" } };
}

async function deletarNotificacao(publicid, userId) {
  const deleted = await Notification.destroy({ where: { publicid, targetUserId: userId } });
  if (!deleted) return { status: 404, body: { success: false, message: "Notificação não encontrada" } };
  return { status: 200, body: { success: true, message: "Notificação deletada" } };
}

async function enviarNotificacaoAdmin({ targetUserPublicId, title, body, link, type } = {}, io = null) {
  if (!title) return { status: 400, body: { error: "O Título é obrigatório." } };

  let targetUserIds = [];
  if (targetUserPublicId === "everyone") {
    const users = await User.findAll({ attributes: ["id"] });
    targetUserIds = users.map((u) => u.id);
  } else {
    const user = await User.findOne({ where: { publicid: targetUserPublicId }, attributes: ["id"] });
    if (!user) return { status: 404, body: { error: "Usuário não encontrado." } };
    targetUserIds.push(user.id);
  }

  const notifType = type || "system";
  await createBulkNotifications(targetUserIds, { type: notifType, title, body, link, io, tag: notifType });
  return { status: 200, body: { success: true, message: `Notificação enviada com sucesso para ${targetUserIds.length} usuário(s)` } };
}

// ==================== Assinaturas Web Push ====================

const obterChavePublicaVapid = () => ({ status: 200, body: { publicKey: publicVapidKey } });

async function inscreverPush(userId, subscription = {}) {
  if (typeof subscription.endpoint !== "string" || !subscription.endpoint.startsWith("https://") || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    return { status: 400, body: { error: "Dados de inscrição push inválidos" } };
  }

  const existing = await PushSubscription.findOne({ where: { endpoint: subscription.endpoint } });
  if (!existing) {
    await PushSubscription.create({
      userId,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth
    });
  } else if (existing.userId !== userId) {
    await existing.update({ userId, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth });
  }
  return { status: 201, body: { success: true, message: "Inscrição salva com sucesso" } };
}

async function desinscreverPush(userId, endpoint) {
  await PushSubscription.destroy({ where: { endpoint, userId } });
  return { status: 200, body: { success: true, message: "Inscrição removida com sucesso" } };
}

async function temAssinaturaPushAtiva(userId, pushEndpoint) {
  const endpoint = typeof pushEndpoint === "string" ? pushEndpoint.trim() : "";
  if (!endpoint) return false;
  const sub = await PushSubscription.findOne({ attributes: ["id"], where: { userId, endpoint } });
  return Boolean(sub);
}

module.exports = {
  createNotification,
  createBulkNotifications,
  sendPushIfOffline,
  temAssinaturaPushAtiva,
  listarNotificacoes,
  contarNaoLidas,
  estaNaoLida,
  marcarLida,
  marcarTodasLidas,
  deletarNotificacao,
  enviarNotificacaoAdmin,
  obterChavePublicaVapid,
  inscreverPush,
  desinscreverPush
};

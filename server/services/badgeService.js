const { Badge, BadgeUser, User } = require("../models");

async function buscarUsuarioEBadge(userPublicId, badgePublicId) {
  const [user, badge] = await Promise.all([
    User.findOne({ where: { publicid: userPublicId }, attributes: ["id"] }),
    Badge.findOne({ where: { publicid: badgePublicId }, attributes: ["id"] })
  ]);
  if (!user || !badge) return { erro: { status: 404, body: { error: "Usuário ou badge não encontrado." } } };
  return { user, badge };
}

async function listarBadges() {
  const badges = await Badge.findAll();
  return { status: 200, body: badges };
}

async function listarBadgesUsuario(userPublicId) {
  const user = await User.findOne({ where: { publicid: userPublicId } });
  if (!user) return { status: 404, body: { error: "Usuário não encontrado." } };

  const badges = await user.getBadges({ joinTableAttributes: [] });
  return { status: 200, body: badges };
}

async function criarBadge(actorId, { name, description, url } = {}) {
  const badge = await Badge.create({ name, description, url, createdbyUserId: actorId });
  return { status: 201, body: badge };
}

async function editarBadge(publicid, { name, description, url } = {}) {
  const badge = await Badge.findOne({ where: { publicid } });
  if (!badge) return { status: 404, body: { error: "Badge não encontrada." } };

  await badge.update({ name, description, url });
  return { status: 200, body: badge };
}

async function atribuirBadge(actorId, { userPublicId, badgePublicId } = {}) {
  const { user, badge, erro } = await buscarUsuarioEBadge(userPublicId, badgePublicId);
  if (erro) return erro;

  const existing = await BadgeUser.findOne({ where: { userId: user.id, badgeId: badge.id } });
  if (existing) return { status: 400, body: { error: "Usuário já possui esta badge." } };

  await BadgeUser.create({ userId: user.id, badgeId: badge.id, createdbyUserId: actorId });
  return { status: 200, body: { message: "Badge atribuída com sucesso." } };
}

async function removerBadgeUsuario({ userPublicId, badgePublicId } = {}) {
  const { user, badge, erro } = await buscarUsuarioEBadge(userPublicId, badgePublicId);
  if (erro) return erro;

  await BadgeUser.destroy({ where: { userId: user.id, badgeId: badge.id } });
  return { status: 200, body: { message: "Badge removida com sucesso." } };
}

async function deletarBadge(publicid) {
  const deleted = await Badge.destroy({ where: { publicid } });
  if (!deleted) return { status: 404, body: { error: "Badge não encontrada." } };
  return { status: 200, body: { message: "Badge excluída com sucesso." } };
}

module.exports = {
  listarBadges,
  listarBadgesUsuario,
  criarBadge,
  editarBadge,
  atribuirBadge,
  removerBadgeUsuario,
  deletarBadge
};

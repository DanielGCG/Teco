const { Follow, User } = require("../models");
const { createNotification } = require("./notificationService");
const { getUserStatus } = require("../routes/socket");

const STATUS_ORDER = { online: 0, ausente: 1, offline: 2 };
const BASIC_USER_ATTRS = ["publicid", "username", "profileimage", "bio"];

async function buscarAlvo(publicid) {
  const user = await User.findOne({ where: { publicid }, attributes: ["id"] });
  if (!user) return { erro: { status: 404, body: { message: "Usuário não encontrado" } } };
  return { targetId: user.id };
}

async function listarAmigosPorId(userId) {
  const friends = await User.findAll({
    include: [
      { model: Follow, as: "followers", where: { followerUserId: userId }, attributes: [] },
      { model: Follow, as: "following", where: { followedUserId: userId }, attributes: [] }
    ],
    attributes: ["id", "publicid", "username", "profileimage", "bio", "roleId", "pronouns"]
  });

  const formatted = friends.map(f => ({
    publicid: f.publicid,
    username: f.username,
    profileimage: f.profileimage,
    bio: f.bio,
    roleId: f.roleId,
    pronouns: f.pronouns,
    status: getUserStatus(f.id)
  }));

  formatted.sort((a, b) => {
    const diff = (STATUS_ORDER[a.status] ?? 2) - (STATUS_ORDER[b.status] ?? 2);
    return diff !== 0 ? diff : (a.username || "").localeCompare(b.username || "", "pt-BR", { sensitivity: "base" });
  });

  return { status: 200, body: { friends: formatted } };
}

async function seguir(user, targetPublicId, io) {
  const { targetId, erro } = await buscarAlvo(targetPublicId);
  if (erro) return erro;
  if (targetId === user.id) return { status: 400, body: { message: "Você não pode seguir a si mesmo" } };

  const existing = await Follow.findOne({ where: { followerUserId: user.id, followedUserId: targetId } });
  if (existing) return { status: 400, body: { message: "Você já segue este usuário" } };

  const follow = await Follow.create({ followerUserId: user.id, followedUserId: targetId });
  const isMutual = Boolean(await Follow.findOne({ where: { followerUserId: targetId, followedUserId: user.id } }));

  await createNotification(isMutual
    ? {
        userId: targetId,
        type: "followaccept",
        title: "Nova Amizade!",
        body: `Você e ${user.username} agora são amigos!`,
        link: `/${user.username}`,
        io,
        socketType: "friend"
      }
    : {
        userId: targetId,
        type: "info",
        title: "Novo Seguidor",
        body: `${user.username} começou a te seguir`,
        link: `/${user.username}`,
        io,
        socketType: "follow"
      }
  );

  return { status: 201, body: { message: "Seguindo com sucesso", follow } };
}

async function deixarDeSeguir(userId, targetPublicId) {
  const { targetId, erro } = await buscarAlvo(targetPublicId);
  if (erro) return erro;

  const deleted = await Follow.destroy({ where: { followerUserId: userId, followedUserId: targetId } });
  if (!deleted) return { status: 404, body: { message: "Você não segue este usuário" } };

  return { status: 200, body: { message: "Deixou de seguir com sucesso" } };
}

async function obterStatus(userId, targetPublicId) {
  const { targetId, erro } = await buscarAlvo(targetPublicId);
  if (erro) return erro;

  const [following, followedBy] = await Promise.all([
    Follow.findOne({ where: { followerUserId: userId, followedUserId: targetId } }),
    Follow.findOne({ where: { followerUserId: targetId, followedUserId: userId } })
  ]);

  return {
    status: 200,
    body: { following: !!following, followedBy: !!followedBy, isMutual: !!(following && followedBy) }
  };
}

async function listarSeguidores(targetPublicId) {
  const { targetId, erro } = await buscarAlvo(targetPublicId);
  if (erro) return erro;

  const rows = await Follow.findAll({
    where: { followedUserId: targetId },
    include: [{ model: User, as: "follower", attributes: BASIC_USER_ATTRS }]
  });
  return { status: 200, body: { followers: rows.map(f => f.follower) } };
}

async function listarSeguindo(targetPublicId) {
  const { targetId, erro } = await buscarAlvo(targetPublicId);
  if (erro) return erro;

  const rows = await Follow.findAll({
    where: { followerUserId: targetId },
    include: [{ model: User, as: "followed", attributes: BASIC_USER_ATTRS }]
  });
  return { status: 200, body: { following: rows.map(f => f.followed) } };
}

async function obterIdsSeguindo(userId) {
  const rows = await Follow.findAll({
    where: { followerUserId: userId },
    attributes: ["followedUserId"]
  });
  return [...rows.map((f) => f.followedUserId), userId];
}

async function listarAmigosUsuario(targetPublicId) {
  const { targetId, erro } = await buscarAlvo(targetPublicId);
  if (erro) return erro;
  return listarAmigosPorId(targetId);
}

module.exports = {
  seguir,
  deixarDeSeguir,
  obterStatus,
  listarSeguidores,
  listarSeguindo,
  listarAmigos: listarAmigosPorId,
  listarAmigosUsuario,
  obterIdsSeguindo
};

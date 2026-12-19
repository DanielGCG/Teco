const bcrypt = require("bcrypt");
const crypto = require("crypto");
const { Op } = require("sequelize");
const { User, UserSession, Role } = require("../models");
const { removerGaleriasUsuario } = require("./galeriaService");
const { isEmailConfigured, enviarEmail, escapeEmailText } = require("../utils/email");

const ADMIN_USER_ATTRS = ["publicid", "username", "roleId", "profileimage", "bio", "createdat", "lastaccess"];

function checkHierarchy(actor, target, { allowOwnerSelf = true, selfMsg = "Você não pode realizar esta ação na própria conta" } = {}) {
  if (actor.id == target.id && (!allowOwnerSelf || actor.roleId > 1)) return selfMsg;
  if (actor.roleId > 1 && actor.roleId >= target.roleId && actor.id != target.id) {
    return "Você não tem permissão para modificar usuários com cargo igual ou superior ao seu";
  }
  return null;
}

async function buscarAlvoComHierarquia(actor, publicid, hierarchyOpts) {
  const targetUser = await User.findOne({ where: { publicid } });
  if (!targetUser) return { erro: { status: 404, body: { message: "Usuário não encontrado" } } };

  const errMsg = checkHierarchy(actor, targetUser, hierarchyOpts);
  if (errMsg) return { erro: { status: 403, body: { message: errMsg } } };

  return { targetUser };
}

async function listarUsuarios(search) {
  let where = {};
  if (search) {
    const term = search.trim().toLowerCase().replace(/^@/, "");
    where = { username: { [Op.like]: `%${term}%` } };
  }
  const users = await User.findAll({ where, attributes: ADMIN_USER_ATTRS, limit: 20 });
  return { status: 200, body: users };
}

async function obterUsuario(publicid) {
  const user = await User.findOne({ where: { publicid }, attributes: ADMIN_USER_ATTRS });
  if (!user) return { status: 404, body: { message: "Usuário não encontrado" } };
  return { status: 200, body: user };
}

async function atualizarUsuario(actor, publicid, { username, roleId, bio } = {}) {
  if (!username) return { status: 400, body: { message: "Username é obrigatório" } };

  const { targetUser, erro } = await buscarAlvoComHierarquia(actor, publicid, {
    selfMsg: "Você não deve editar seu próprio usuário por aqui (use a página de perfil)"
  });
  if (erro) return erro;

  const nomeUser = ("@" + username.trim().replace(/^@/, "")).slice(0, 16).toLowerCase();

  let parsedRoleId;
  if (roleId !== undefined && roleId !== null && roleId !== "") {
    parsedRoleId = parseInt(roleId, 10);
    if (!Number.isInteger(parsedRoleId)) return { status: 400, body: { message: "Cargo inválido" } };
    const roleExists = await Role.findByPk(parsedRoleId);
    if (!roleExists) return { status: 400, body: { message: "Cargo não encontrado" } };
    if (actor.roleId > 1 && actor.roleId >= parsedRoleId) {
      return { status: 403, body: { message: "Você não tem permissão para conceder um cargo igual ou superior ao seu" } };
    }
  }

  const existing = await User.findOne({ where: { username: nomeUser, id: { [Op.ne]: targetUser.id } }, attributes: ["id"] });
  if (existing) return { status: 409, body: { message: "Username já está em uso" } };

  await targetUser.update({
    username: nomeUser,
    roleId: parsedRoleId !== undefined ? parsedRoleId : targetUser.roleId,
    bio: bio !== undefined ? bio : targetUser.bio
  });

  return { status: 200, body: { message: "Usuário atualizado com sucesso" } };
}

async function resetarSenha(actor, publicid) {
  if (!isEmailConfigured()) return { status: 500, body: { message: "Serviço de e-mail com problema, tente novamente mais tarde" } };

  const { targetUser, erro } = await buscarAlvoComHierarquia(actor, publicid, {
    selfMsg: "Use o editor de perfil para alterar sua própria senha"
  });
  if (erro) return erro;
  if (!targetUser.email) return { status: 400, body: { message: "Usuário não possui e-mail cadastrado" } };

  const tempPassword = crypto.randomBytes(8).toString("base64url");
  const { error: mailError } = await enviarEmail({
    to: targetUser.email,
    subject: "Sua senha no Teco foi redefinida",
    html: `<p>Olá ${escapeEmailText(targetUser.username)},</p><p>Um administrador redefiniu sua senha no Teco. Sua nova senha temporária é:</p><p><strong>${tempPassword}</strong></p><p>Por segurança, faça login e altere sua senha na página de edição de perfil assim que possível.</p>`
  });
  if (mailError) {
    console.error("[Admin Reset Password] Erro ao enviar e-mail:", mailError);
    return { status: 502, body: { message: "Falha ao enviar e-mail de redefinição de senha" } };
  }

  await targetUser.update({ passwordhash: await bcrypt.hash(tempPassword, 10) });
  await UserSession.destroy({ where: { userId: targetUser.id } });
  return { status: 200, body: { message: "Nova senha temporária enviada para o e-mail do usuário" } };
}

async function atualizarEmail(actor, publicid, newEmail) {
  if (!newEmail || !newEmail.includes("@")) return { status: 400, body: { message: "E-mail inválido" } };

  const { targetUser, erro } = await buscarAlvoComHierarquia(actor, publicid, {
    selfMsg: "Use o editor de perfil para alterar seu próprio e-mail"
  });
  if (erro) return erro;

  const existing = await User.findOne({ where: { email: newEmail, id: { [Op.ne]: targetUser.id } }, attributes: ["id"] });
  if (existing) return { status: 409, body: { message: "E-mail já está em uso" } };

  await targetUser.update({ email: newEmail, emailVerified: true });
  return { status: 200, body: { message: "E-mail atualizado com sucesso" } };
}

async function deletarUsuario(actor, publicid) {
  const { targetUser, erro } = await buscarAlvoComHierarquia(actor, publicid, {
    allowOwnerSelf: false,
    selfMsg: "Você não pode deletar sua própria conta"
  });
  if (erro) return erro;

  if (targetUser.roleId === 1) {
    const ownerCount = await User.count({ where: { roleId: 1 } });
    if (ownerCount <= 1) return { status: 403, body: { message: "Não é possível deletar o último dono do sistema" } };
  }

  const userId = targetUser.id;
  await removerGaleriasUsuario(userId);
  await UserSession.destroy({ where: { userId } });
  await targetUser.destroy();

  return { status: 200, body: { message: "Usuário deletado com sucesso" } };
}

module.exports = {
  listarUsuarios,
  obterUsuario,
  atualizarUsuario,
  resetarSenha,
  atualizarEmail,
  deletarUsuario
};

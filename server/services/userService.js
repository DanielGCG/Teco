const bcrypt = require("bcrypt");
const crypto = require("crypto");
const { Op } = require("sequelize");
const { User, UserSession, Role, LegalDocument, UserConsentHistory } = require("../models");
const { removerGaleriasUsuario } = require("./galeriaService");
const { isEmailConfigured, enviarEmail, escapeEmailText } = require("../utils/email");

const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const EMAIL_COOLDOWN_MS = 60 * 1000;

const PROFILE_ATTRS = [
  "publicid", "username", "bannerimage", "backgroundimage", "backgroundcolor",
  "backgroundfill", "profileimage", "bio", "pronouns", "postcount",
  "createdat", "lastaccess", "roleId", "listenbrainzusername"
];

// ==================== Helpers internos ====================

const normalizarUsername = (raw, maxLen = null) => {
  const clean = "@" + String(raw || "").trim().replace(/^@/, "");
  return (maxLen ? clean.slice(0, maxLen) : clean).toLowerCase();
};

function checarCooldownEmail(user) {
  if (!user.verificationExpires) return null;
  const elapsed = EMAIL_TOKEN_TTL_MS - (user.verificationExpires.getTime() - Date.now());
  if (elapsed >= 0 && elapsed < EMAIL_COOLDOWN_MS) {
    return Math.ceil((EMAIL_COOLDOWN_MS - elapsed) / 1000);
  }
  return null;
}

async function enviarEmailVerificacao(user, baseUrl) {
  if (!isEmailConfigured()) return;
  user.verificationToken = crypto.randomUUID();
  user.verificationExpires = new Date(Date.now() + EMAIL_TOKEN_TTL_MS);
  await user.save();

  const link = `${baseUrl}/api/users/verify-email?token=${encodeURIComponent(user.verificationToken)}`;
  try {
    await enviarEmail({
      to: user.email,
      subject: "Confirme seu e-mail no Teco",
      html: `<p>Olá ${escapeEmailText(user.username)},</p><p>Bem-vindo ao Teco! Por favor, confirme seu e-mail clicando no link abaixo:</p><p><a href="${link}">${link}</a></p><p>Válido por 24 horas.</p>`
    });
  } catch (err) {
    console.error("[Users] Erro envio e-mail:", err);
  }
}

async function consultarBotecoScrobble(endpointPath) {
  const botecoUrl = process.env.BOTECOSCROBBLE_URL?.trim();
  const botecoToken = process.env.BOTECOSCROBBLE_WIDGET_TOKEN;
  if (!botecoUrl || !botecoToken) {
    return { status: 500, body: { error: "Integração musical não configurada no servidor" } };
  }

  const targetUrl = `${botecoUrl.replace(/\/$/, "")}${endpointPath}`.replace("localhost", "127.0.0.1");
  const response = await fetch(targetUrl, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": "TecoApp/1.0",
      Authorization: `Bearer ${botecoToken}`
    }
  });

  if (!response.ok) return { status: response.status, body: { error: "Erro na API de músicas" } };

  const rawText = await response.text();
  if (rawText.trim().startsWith("<")) {
    return { status: 502, body: { error: "A API retornou HTML em vez de JSON" } };
  }
  return { status: 200, body: JSON.parse(rawText) };
}

// ==================== Autenticação & Sessão ====================

async function validarSessao(cookie) {
  if (!cookie) return { status: 400, body: { valid: false } };

  const session = await UserSession.findOne({
    where: { cookie, expiresat: { [Op.gt]: new Date() } },
    include: [{ model: User, attributes: ["publicid", "username", "roleId"] }]
  });
  if (!session?.User) return { status: 200, body: { valid: false } };

  return {
    status: 200,
    body: {
      valid: true,
      user: {
        publicid: session.User.publicid,
        username: session.User.username,
        roleId: session.User.roleId
      }
    }
  };
}

async function fazerLogin({ username, password }) {
  const normalized = normalizarUsername(username);
  const user = await User.findOne({
    where: { username: normalized },
    attributes: ["id", "username", "passwordhash"]
  });
  if (!user || !(await bcrypt.compare(password, user.passwordhash))) {
    return { status: 401, body: { message: "Credenciais inválidas" } };
  }

  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const cookieValue = crypto.randomBytes(32).toString("hex");
  await UserSession.create({ userId: user.id, cookie: cookieValue, expiresat: expiresAt });

  return {
    status: 200,
    body: { message: "Login realizado com sucesso", expiresAt },
    sessionCookie: cookieValue,
    userCookie: user
  };
}

async function registrarUsuario({ username, password, bio, consent, email }, baseUrl) {
  const normalized = normalizarUsername(username, 16);
  const latestDoc = await LegalDocument.findOne({ order: [["version", "DESC"]], attributes: ["id", "version"] });
  const currentConsentVersion = latestDoc ? latestDoc.version : 0;

  if (currentConsentVersion > 0 && !consent) {
    return { status: 400, body: { message: "Você deve aceitar os Termos de Uso e a Política de Privacidade para se registrar" } };
  }

  const [existingEmail, existingUser] = await Promise.all([
    User.findOne({ where: { email }, attributes: ["id"] }),
    User.findOne({ where: { username: normalized }, attributes: ["id"] })
  ]);
  if (existingEmail) return { status: 409, body: { message: "E-mail já cadastrado" } };
  if (existingUser) return { status: 409, body: { message: "Username já existe" } };

  const passwordhash = await bcrypt.hash(password, 10);
  const newUser = await User.create({
    username: normalized,
    passwordhash,
    email,
    emailVerified: false,
    bio,
    consentVersion: currentConsentVersion
  });

  if (currentConsentVersion > 0 && latestDoc) {
    await UserConsentHistory.create({ userId: newUser.id, legalDocumentId: latestDoc.id });
  }

  await enviarEmailVerificacao(newUser, baseUrl);
  return { status: 201, body: { message: "Conta criada. Verifique seu e-mail", username: normalized } };
}

async function fazerLogout(sessionCookie) {
  if (sessionCookie) {
    await UserSession.destroy({ where: { cookie: sessionCookie } }).catch(() => {});
  }
  return { status: 200, body: { message: "Logout realizado com sucesso" }, clearAuthCookies: true };
}

// ==================== E-mail, Senha, Consentimento e Conta ====================

async function verificarEmail(token) {
  const user = await User.findOne({ where: { verificationToken: token || "" } });
  if (!user || (user.verificationExpires && user.verificationExpires < new Date())) {
    return { status: 200, text: "Token inválido ou expirado. Faça login e solicite um novo envio" };
  }
  user.emailVerified = true;
  user.verificationToken = null;
  user.verificationExpires = null;
  await user.save();
  return { redirect: "/" };
}

async function reenviarVerificacao(userId, baseUrl) {
  const user = await User.findByPk(userId);
  if (!user || user.emailVerified || !user.email) return { status: 400, body: { message: "Inválido" } };

  const wait = checarCooldownEmail(user);
  if (wait) return { status: 429, body: { message: `Aguarde ${wait} segundos antes de reenviar` } };

  await enviarEmailVerificacao(user, baseUrl);
  return { status: 200, body: { message: "E-mail reenviado" } };
}

async function atualizarEmail(userId, email, baseUrl) {
  if (!email || !email.includes("@")) return { status: 400, body: { message: "E-mail inválido" } };

  const existing = await User.findOne({ where: { email }, attributes: ["id"] });
  if (existing && existing.id !== userId) return { status: 409, body: { message: "E-mail em uso" } };

  const user = await User.findByPk(userId);
  const wait = checarCooldownEmail(user);
  if (wait) return { status: 429, body: { message: `Aguarde ${wait} segundos antes de tentar novamente` } };

  user.email = email;
  user.emailVerified = false;
  await enviarEmailVerificacao(user, baseUrl);
  return { status: 200, body: { message: "E-mail atualizado. Verifique sua caixa de entrada" } };
}

async function atualizarSenha(userId, { currentPassword, newPassword }, currentSessionCookie) {
  const user = await User.findByPk(userId, { attributes: ["id", "passwordhash"] });
  if (!user) return { status: 404, body: { message: "Usuário não encontrado" } };

  if (!(await bcrypt.compare(currentPassword, user.passwordhash))) {
    return { status: 401, body: { message: "Senha atual está incorreta" } };
  }

  await user.update({ passwordhash: await bcrypt.hash(newPassword, 10) });
  await UserSession.destroy({
    where: {
      userId,
      ...(currentSessionCookie ? { cookie: { [Op.ne]: currentSessionCookie } } : {})
    }
  });
  return { status: 200, body: { message: "Senha atualizada com sucesso!" } };
}

async function aceitarTermos(userId) {
  const latestDoc = await LegalDocument.findOne({ order: [["version", "DESC"]] });
  if (!latestDoc) return { status: 400, body: { message: "Não há termos cadastrados" } };

  await User.update({ consentVersion: latestDoc.version }, { where: { id: userId } });
  await UserConsentHistory.create({ userId, legalDocumentId: latestDoc.id });
  return { status: 200, body: { message: "Consentimento atualizado com sucesso" } };
}

async function deletarConta(userId, password) {
  if (!password || typeof password !== "string") {
    return { status: 400, body: { message: "Senha atual é obrigatória para deletar a conta" } };
  }

  const user = await User.findByPk(userId, { attributes: ["id", "passwordhash"] });
  if (!user || !(await bcrypt.compare(password, user.passwordhash))) {
    return { status: 401, body: { message: "Senha incorreta" } };
  }

  await UserSession.destroy({ where: { userId } });
  await removerGaleriasUsuario(userId);
  await User.destroy({ where: { id: userId } });

  return { status: 200, body: { message: "Conta deletada com sucesso" }, clearAuthCookies: true };
}

// ==================== Perfil, Busca & Música ====================

async function obterMeuPerfil(userId) {
  const user = await User.findByPk(userId, {
    attributes: [...PROFILE_ATTRS, "email", "emailVerified"]
  });
  if (!user) return { status: 404, body: { message: "Usuário não encontrado" } };
  return { status: 200, body: user };
}

async function atualizarMeuPerfil(user, body) {
  let { username, bannerimage, backgroundimage, backgroundcolor, backgroundfill, profileimage, bio, pronouns, listenbrainzusername } = body;
  username = username ? normalizarUsername(username, 16) : user.username;
  if (!backgroundcolor || backgroundcolor.trim() === "") backgroundcolor = null;
  if (backgroundimage === "") backgroundimage = null;

  const existing = await User.findOne({ where: { username, id: { [Op.ne]: user.id } }, attributes: ["id"] });
  if (existing) return { status: 409, body: { message: "Username já está em uso" } };

  try {
    await User.update(
      { username, bannerimage, backgroundimage, backgroundcolor, backgroundfill, profileimage, bio, pronouns, listenbrainzusername },
      { where: { id: user.id } }
    );
  } catch (err) {
    if (err.name === "SequelizeUniqueConstraintError") {
      return { status: 409, body: { message: "Username já está em uso" } };
    }
    throw err;
  }

  const updatedUser = await User.findByPk(user.id);
  return {
    status: 200,
    body: { message: "Perfil atualizado com sucesso", username, bannerimage, backgroundimage, backgroundcolor, backgroundfill, profileimage, bio, pronouns },
    userCookie: updatedUser
  };
}

async function buscarUsuarios(viewerId, { q = "", page = 1, limit = 10 } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.max(1, Math.min(20, parseInt(limit, 10) || 10));
  const queryStr = q.toLowerCase().startsWith("@") ? q.toLowerCase() : `@${q.toLowerCase()}`;

  const { count, rows: users } = await User.findAndCountAll({
    where: { username: { [Op.like]: `${queryStr}%` }, id: { [Op.ne]: viewerId } },
    attributes: ["publicid", "username", "profileimage"],
    order: [["username", "ASC"]],
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit
  });

  return {
    status: 200,
    body: { users, currentPage: safePage, totalPages: Math.ceil(count / safeLimit), totalItems: count }
  };
}

async function obterPerfilPublico(username) {
  const user = await User.findOne({
    where: { username },
    attributes: PROFILE_ATTRS,
    include: [{ model: Role, as: "role", attributes: ["name"] }]
  });
  if (!user) return { status: 404, body: { message: "Usuário não encontrado" } };
  return { status: 200, body: user };
}

const obterWidgetMusica = (listenbrainzUser) =>
  consultarBotecoScrobble(`/api/widget/${encodeURIComponent(listenbrainzUser)}`);

const obterTop5Musica = () => consultarBotecoScrobble("/api/top5");

module.exports = {
  validarSessao,
  fazerLogin,
  registrarUsuario,
  fazerLogout,
  verificarEmail,
  reenviarVerificacao,
  atualizarEmail,
  atualizarSenha,
  aceitarTermos,
  deletarConta,
  obterMeuPerfil,
  atualizarMeuPerfil,
  buscarUsuarios,
  obterPerfilPublico,
  obterWidgetMusica,
  obterTop5Musica
};

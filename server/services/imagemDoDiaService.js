const { Op } = require("sequelize");
const { ImagemDoDia, ImagemDoDiaBorder, User } = require("../models");
const { createBulkNotifications } = require("./notificationService");
const { isHttpUrl } = require("../utils/sanitize");

// ==================== Rotação & Notificação ====================

function notificarNovaImagem(io) {
  setImmediate(async () => {
    try {
      const users = await User.findAll({ attributes: ["id"] });
      await createBulkNotifications(users.map((u) => u.id), {
        type: "info",
        title: "Nova Imagem do Dia!",
        body: "saiu do forno bb! venha conferir!",
        link: "/imagemdodia",
        io,
        tag: "imagem-do-dia"
      });
    } catch (err) {
      console.error("[ImagemDoDia] Erro ao notificar usuários:", err);
    }
  });
}

async function ativarImagem(proxima, io) {
  if (!proxima) return null;
  const maxPos = (await ImagemDoDia.max("position")) || 0;
  proxima.position = maxPos + 1;
  proxima.activatedat = new Date();
  await proxima.save();

  notificarNovaImagem(io);
  return proxima;
}

async function verificarRotacao(io) {
  try {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const atual = await ImagemDoDia.findOne({
      where: { position: { [Op.gt]: 0 } },
      order: [["position", "DESC"]]
    });

    if (atual && (!atual.activatedat || new Date(atual.activatedat) < hoje)) {
      const proxima = await ImagemDoDia.findOne({ where: { position: 0 }, order: [["createdat", "ASC"]] });
      if (proxima) {
        await ativarImagem(proxima, io);
        console.log(`[ImagemDoDia] Rotação automática concluída: imagem ${proxima.id} ativada`);
      }
    }
  } catch (err) {
    console.error("[ImagemDoDia] Erro na rotação automática:", err);
  }
}

// ==================== Casos de uso (Público) ====================

async function obterAtual(io) {
  await verificarRotacao(io);
  const imagem = await ImagemDoDia.findOne({
    where: { position: { [Op.gt]: 0 } },
    order: [["position", "DESC"]],
    include: [{ model: ImagemDoDiaBorder, as: "border" }]
  });
  if (!imagem) return { status: 404, body: { message: "Imagem do dia não encontrada" } };
  return { status: 200, body: imagem };
}

async function listarAtivas() {
  const imagens = await ImagemDoDia.findAll({
    where: { position: { [Op.gt]: 0 } },
    order: [["position", "DESC"]],
    include: [
      { model: User, as: "requester", attributes: ["username", "profileimage"] },
      { model: ImagemDoDiaBorder, as: "border" }
    ]
  });
  return { status: 200, body: imagens };
}

async function listarMolduras() {
  const borders = await ImagemDoDiaBorder.findAll({ order: [["createdat", "DESC"]] });
  return { status: 200, body: borders };
}

async function sugerirImagem(user, { fileUrl, text, borderPublicId, borderUrl } = {}, io = null) {
  if (!fileUrl || !text) return { status: 400, body: { message: "Campos obrigatórios: file, text" } };
  if (!isHttpUrl(fileUrl)) return { status: 400, body: { message: "URL da imagem inválida" } };
  if (borderUrl && !isHttpUrl(borderUrl)) return { status: 400, body: { message: "URL da moldura inválida" } };

  let finalBorderId = null;
  if (borderUrl) {
    const newBorder = await ImagemDoDiaBorder.create({ url: borderUrl, name: "Custom", createdbyUserId: user?.id || null });
    finalBorderId = newBorder.id;
  } else {
    if (borderPublicId) {
      const border = await ImagemDoDiaBorder.findOne({ where: { publicid: borderPublicId }, attributes: ["id"] });
      if (border) finalBorderId = border.id;
    }
    if (!finalBorderId) {
      const defaultBorder = await ImagemDoDiaBorder.findOne({ order: [["id", "ASC"]], attributes: ["id"] });
      finalBorderId = defaultBorder ? defaultBorder.id : null;
    }
  }

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const imagemHoje = await ImagemDoDia.findOne({
    where: { position: { [Op.gt]: 0 }, activatedat: { [Op.gte]: hoje } },
    attributes: ["id"]
  });

  const ativarAgora = !imagemHoje;
  const position = ativarAgora ? ((await ImagemDoDia.max("position")) || 0) + 1 : 0;

  const novaImagem = await ImagemDoDia.create({
    url: fileUrl,
    borderId: finalBorderId,
    text,
    position,
    activatedat: ativarAgora ? new Date() : null,
    createdbyUserId: user ? user.id : null
  });

  if (ativarAgora) notificarNovaImagem(io);

  return { status: 201, body: novaImagem };
}

// ==================== Casos de uso (Admin) ====================

async function listarFila() {
  const fila = await ImagemDoDia.findAll({
    where: { position: 0 },
    order: [["createdat", "ASC"]],
    include: [
      { model: User, as: "requester", attributes: ["username", "publicid"] },
      { model: ImagemDoDiaBorder, as: "border" }
    ]
  });
  return { status: 200, body: fila };
}

async function contarFila() {
  const count = await ImagemDoDia.count({ where: { position: 0 } });
  return { status: 200, body: { count } };
}

async function ativarProxima(io) {
  const proxima = await ImagemDoDia.findOne({ where: { position: 0 }, order: [["createdat", "ASC"]] });
  if (!proxima) return { status: 404, body: { message: "Nenhuma imagem na fila de espera" } };

  await ativarImagem(proxima, io);
  return { status: 200, body: { message: "Imagem ativada com sucesso!", imagem: proxima } };
}

async function removerImagem(publicid) {
  const deleted = await ImagemDoDia.destroy({ where: { publicid } });
  if (!deleted) return { status: 404, body: { message: "Imagem não encontrada" } };
  return { status: 200, body: { message: "Removida com sucesso" } };
}

async function adicionarMoldura(userId, { url, nome } = {}) {
  if (!url || !nome) return { status: 400, body: { message: "Campos obrigatórios: file, nome" } };
  if (!isHttpUrl(url)) return { status: 400, body: { message: "URL da moldura inválida" } };

  const novaBorder = await ImagemDoDiaBorder.create({ url, name: nome, createdbyUserId: userId });
  return { status: 201, body: novaBorder };
}

async function removerMoldura(publicid) {
  const deleted = await ImagemDoDiaBorder.destroy({ where: { publicid } });
  if (!deleted) return { status: 404, body: { message: "Moldura não encontrada" } };
  return { status: 200, body: { message: "Moldura removida com sucesso" } };
}

module.exports = {
  verificarRotacao,
  obterAtual,
  listarAtivas,
  listarMolduras,
  sugerirImagem,
  listarFila,
  contarFila,
  ativarProxima,
  removerImagem,
  adicionarMoldura,
  removerMoldura
};

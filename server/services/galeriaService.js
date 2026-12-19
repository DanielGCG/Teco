const { Op } = require("sequelize");
const { Galeria, GaleriaItem, GaleriaContributor, User } = require("../models");
const { isFileServerUrl } = require("../utils/fileServer");
const { issueMediaTicket } = require("../utils/directUpload");
const { isHttpUrl } = require("../utils/sanitize");

const OWNER_INCLUDE = { model: User, as: "owner", attributes: ["username", "profileimage", "publicid"] };
const ALLOWED_MEDIA_TYPES = new Set(["video", "audio", "image/gif"]);

const toBool = (v) => v === true || v === "true";

async function obterAcesso(gallery, user) {
  if (user.roleId <= 10 || gallery.createdbyUserId === user.id) {
    return { canEditItems: true, canManage: true, isCollaborator: false };
  }
  const isCollaborator = Boolean(await GaleriaContributor.findOne({ where: { galleryId: gallery.id, userId: user.id } }));
  return { canEditItems: isCollaborator || Boolean(gallery.ispublic), canManage: false, isCollaborator };
}

async function carregarComPermissao(publicid, user) {
  const gallery = await Galeria.findOne({ where: { publicid } });
  if (!gallery) return { erro: { status: 404, body: { success: false, message: "Galeria não encontrada" } } };

  const access = await obterAcesso(gallery, user);
  if (!access.canEditItems) {
    return { erro: { status: 403, body: { success: false, message: "Sem permissão para editar esta galeria" } } };
  }
  return { gallery, access };
}

// ==================== Galerias ====================

async function listarGalerias(userPublicId = null) {
  const where = {};
  if (userPublicId) {
    const targetUser = await User.findOne({ where: { publicid: userPublicId }, attributes: ["id"] });
    if (!targetUser) return { status: 404, body: { success: false, message: "Usuário não encontrado" } };
    where.createdbyUserId = targetUser.id;
  }

  const galleries = await Galeria.findAll({
    where,
    include: [OWNER_INCLUDE],
    order: [["createdat", "DESC"]]
  });
  return { status: 200, body: { success: true, galleries } };
}

async function obterGaleria(publicid) {
  const gallery = await Galeria.findOne({
    where: { publicid },
    include: [
      OWNER_INCLUDE,
      { model: GaleriaItem, as: "items", include: [{ model: User, as: "uploader", attributes: ["username", "publicid"] }] },
      { model: User, as: "collaborators", attributes: ["username", "publicid"] }
    ],
    order: [
      [{ model: GaleriaItem, as: "items" }, "positionz", "ASC"],
      [{ model: GaleriaItem, as: "items" }, "id", "ASC"]
    ]
  });
  if (!gallery) return { status: 404, body: { success: false, message: "Galeria não encontrada" } };
  return { status: 200, body: { success: true, gallery } };
}

async function criarGaleria(userId, body = {}) {
  const { name, description, ispublic, backgroundcolor, cardcolor, gridxsize, coverurl } = body;
  if (!name) return { status: 400, body: { success: false, message: "Nome é obrigatório" } };

  const gallery = await Galeria.create({
    name,
    description,
    coverurl: coverurl || null,
    createdbyUserId: userId,
    ispublic: toBool(ispublic),
    backgroundcolor: backgroundcolor || undefined,
    cardcolor: cardcolor || undefined,
    gridxsize: gridxsize ? parseInt(gridxsize, 10) : 12,
    gridysize: 12
  });
  return { status: 201, body: { success: true, gallery } };
}

async function atualizarGaleria(publicid, user, body = {}) {
  const { gallery, access, erro } = await carregarComPermissao(publicid, user);
  if (erro) return erro;

  const { name, description, ispublic, gridxsize, layout, collaborators } = body;

  if (access.canManage || access.isCollaborator) {
    if (name) gallery.name = name;
    if (description !== undefined) gallery.description = description;
    if (ispublic !== undefined && access.canManage) gallery.ispublic = toBool(ispublic);
    if (gridxsize !== undefined) gallery.gridxsize = parseInt(gridxsize, 10) || gallery.gridxsize;

    for (const field of ["backgroundcolor", "cardcolor", "fontfamily", "backgroundfill", "fontcolor"]) {
      if (body[field]) gallery[field] = body[field];
    }

    if (toBool(body.remove_background)) gallery.backgroundurl = null;
    if (toBool(body.remove_cover)) gallery.coverurl = null;
    if (isHttpUrl(body.backgroundurl)) gallery.backgroundurl = body.backgroundurl;
    if (isHttpUrl(body.coverurl)) gallery.coverurl = body.coverurl;

    await gallery.save();
  }

  if (layout) {
    let parsed;
    try { parsed = typeof layout === "string" ? JSON.parse(layout) : layout; } catch { parsed = null; }
    if (Array.isArray(parsed)) {
      await Promise.all(parsed.filter(i => i.publicid).map((item) => {
        const updateData = { positionz: item.positionz || 0 };
        if (item.showtitle !== undefined) updateData.showtitle = item.showtitle;
        if (item.objectfit !== undefined) updateData.objectfit = item.objectfit;

        if (item.startpositionx !== undefined) {
          updateData.startpositionx = parseInt(item.startpositionx, 10) || 1;
          if (item.grid_w !== undefined) updateData.endpositionx = updateData.startpositionx + (parseInt(item.grid_w, 10) || 1) - 1;
        }
        if (item.startpositiony !== undefined) {
          updateData.startpositiony = parseInt(item.startpositiony, 10) || 1;
          if (item.grid_h !== undefined) updateData.endpositiony = updateData.startpositiony + (parseInt(item.grid_h, 10) || 1) - 1;
        }

        return GaleriaItem.update(updateData, { where: { publicid: item.publicid, galleryId: gallery.id } }).catch(() => {});
      }));
    }
  }

  if (collaborators && access.canManage) {
    let colabsArray;
    try { colabsArray = typeof collaborators === "string" ? JSON.parse(collaborators) : collaborators; } catch { colabsArray = null; }
    if (Array.isArray(colabsArray)) {
      await GaleriaContributor.destroy({ where: { galleryId: gallery.id } });
      if (colabsArray.length) {
        const users = await User.findAll({ where: { publicid: colabsArray }, attributes: ["id"] });
        if (users.length) {
          await GaleriaContributor.bulkCreate(users.map(u => ({ galleryId: gallery.id, userId: u.id })));
        }
      }
    }
  }

  return { status: 200, body: { success: true, message: "Galeria atualizada com sucesso", gallery } };
}

async function deletarGaleria(publicid, user) {
  const { gallery, access, erro } = await carregarComPermissao(publicid, user);
  if (erro) return erro;
  if (!access.canManage) return { status: 403, body: { success: false, message: "Apenas o dono ou moderador pode excluir" } };

  await gallery.destroy();
  return { status: 200, body: { success: true, message: "Galeria excluída com sucesso" } };
}

// ==================== Itens da Galeria ====================

async function emitirTicketUpload(publicid, user, { name, type, size } = {}) {
  const { gallery, erro } = await carregarComPermissao(publicid, user);
  if (erro) return erro;

  return issueMediaTicket({
    name,
    type,
    size,
    folder: `galerias/${gallery.publicid}`,
    allowAudio: true
  });
}

async function adicionarItem(publicid, user, body = {}) {
  const { gallery, erro } = await carregarComPermissao(publicid, user);
  if (erro) return erro;

  const itemType = body.item_type || "media";
  let fileUrl = null;
  let coverUrl = body.cover_url || null;
  let mediaType;
  let title = body.title || "Sem título";
  let textBody = null;

  if (itemType === "media") {
    if (!body.media_url) return { status: 400, body: { success: false, message: "Arquivo de mídia não informado" } };
    if (!isFileServerUrl(body.media_url, `galerias/${gallery.publicid}/`)) {
      return { status: 400, body: { success: false, message: "A URL da mídia não pertence a esta galeria" } };
    }
    fileUrl = body.media_url;
    title = body.title || body.media_name || "Sem título";
    mediaType = ALLOWED_MEDIA_TYPES.has(body.media_type) ? body.media_type : "image/gif";
    coverUrl = coverUrl || fileUrl;
  } else if (itemType === "text") {
    if (!body.text_content) return { status: 400, body: { success: false, message: "Texto não informado" } };
    textBody = body.text_content;
    mediaType = "text";
    title = body.title || "Texto";
  } else if (itemType === "link") {
    if (!body.link_url) return { status: 400, body: { success: false, message: "Link não informado" } };
    if (!isHttpUrl(body.link_url)) return { status: 400, body: { success: false, message: "URL do link inválida" } };
    fileUrl = body.link_url;
    mediaType = "link";
    title = body.title || "Link";
  } else {
    return { status: 400, body: { success: false, message: "Tipo de item inválido" } };
  }

  const maxZ = await GaleriaItem.max("positionz", { where: { galleryId: gallery.id } });
  const startX = body.startpositionx ? parseInt(body.startpositionx, 10) : 1;
  const startY = body.startpositiony ? parseInt(body.startpositiony, 10) : 1;

  const item = await GaleriaItem.create({
    galleryId: gallery.id,
    coverurl: coverUrl,
    contenturl: fileUrl,
    textbody: textBody,
    title,
    type: mediaType,
    showtitle: false,
    roundedcorners: false,
    editedbyUserId: user.id,
    positionz: (maxZ || 0) + 1,
    startpositionx: startX,
    startpositiony: startY,
    endpositionx: startX + (parseInt(body.grid_w, 10) || 1) - 1,
    endpositiony: startY + (parseInt(body.grid_h, 10) || 1) - 1
  });

  return { status: 201, body: { success: true, item } };
}

async function atualizarItem(publicid, itemPublicId, user, body = {}) {
  const { gallery, erro } = await carregarComPermissao(publicid, user);
  if (erro) return erro;

  const item = await GaleriaItem.findOne({ where: { publicid: itemPublicId, galleryId: gallery.id } });
  if (!item) return { status: 404, body: { success: false, message: "Item não encontrado" } };

  const parseVal = (v) => (v === "true" || v === "false" ? v === "true" : v);
  if (body.title !== undefined) item.title = body.title;
  if (body.textbody !== undefined) item.textbody = body.textbody;
  if (body.objectfit !== undefined) item.objectfit = body.objectfit;
  if (body.showtitle !== undefined) item.showtitle = parseVal(body.showtitle);
  if (body.positionz !== undefined) item.positionz = parseInt(body.positionz, 10) || 0;
  if (body.roundedcorners !== undefined) item.roundedcorners = parseVal(body.roundedcorners);

  if (body.cover_url && !(item.type || "").toLowerCase().startsWith("image/")) {
    item.coverurl = body.cover_url;
  } else if (!body.cover_url && toBool(body.remove_cover)) {
    item.coverurl = null;
  }

  await item.save();
  return { status: 200, body: { success: true, item } };
}

async function removerItem(publicid, itemPublicId, user) {
  const { gallery, access, erro } = await carregarComPermissao(publicid, user);
  if (erro) return erro;

  const item = await GaleriaItem.findOne({ where: { publicid: itemPublicId, galleryId: gallery.id } });
  if (!item) return { status: 404, body: { success: false, message: "Item não encontrado" } };

  const canDelete = access.canManage || access.isCollaborator || item.editedbyUserId === user.id;
  if (!canDelete) return { status: 403, body: { success: false, message: "Sem permissão para remover este item" } };

  await item.destroy();
  return { status: 200, body: { success: true, message: "Item removido com sucesso" } };
}

async function removerGaleriasUsuario(userId) {
  const galerias = await Galeria.findAll({ where: { createdbyUserId: userId }, attributes: ["id"] });
  if (galerias.length) {
    const ids = galerias.map((g) => g.id);
    await GaleriaItem.destroy({ where: { galleryId: { [Op.in]: ids } } });
    await GaleriaContributor.destroy({ where: { galleryId: { [Op.in]: ids } } });
    await Galeria.destroy({ where: { id: { [Op.in]: ids } } });
  }
  await GaleriaContributor.destroy({ where: { userId } });
}

module.exports = {
  listarGalerias,
  obterGaleria,
  criarGaleria,
  atualizarGaleria,
  deletarGaleria,
  removerGaleriasUsuario,
  emitirTicketUpload,
  adicionarItem,
  atualizarItem,
  removerItem
};

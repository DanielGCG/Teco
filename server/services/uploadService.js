const { issueMediaTicket } = require("../utils/directUpload");

const FOLDER_RULES = {
  profiles: { folder: "profiles" },
  backgrounds: { folder: "backgrounds" },
  pagebackgrounds: { folder: "pagebackgrounds" },
  blogs: {},
  configs: { folder: "configs", minRole: 10 },
  badges: { folder: "badges", minRole: 10 },
  stamps: { folder: "stamps", minRole: 5 },
  galerias: { folder: "galerias/capas" },
  pets: { folder: "pets" },
  "pets/items": { folder: "pets/items", minRole: 5 },
  "pets/sounds": { folder: "pets/sounds", minRole: 5, allowAudio: true },
  imagemdodia: { folder: "imagemdodia" },
  "imagemdodia/borders": { folder: "imagemdodia/borders", minRole: 10 }
};

function emitirTicketUpload(user, { name, type, size, folder } = {}) {
  const rule = FOLDER_RULES[folder];
  if (!rule) return { status: 400, body: { success: false, error: "Pasta de upload inválida" } };
  if (rule.minRole && user.roleId > rule.minRole) {
    return { status: 403, body: { success: false, error: "Sem permissão para este upload" } };
  }

  return issueMediaTicket({
    name,
    type,
    size,
    folder: rule.folder || `${folder}/${user.publicid}`,
    allowVideo: false,
    allowAudio: Boolean(rule.allowAudio),
    otherLimitMB: rule.allowAudio ? 5 : 25
  });
}

module.exports = { emitirTicketUpload };

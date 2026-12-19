const { SystemConfig, LegalDocument } = require("../models");
const { runGarbageCollector } = require("../utils/garbageCollector");
const systemConfigMiddleware = require("../middlewares/systemConfigMiddleware");
const { clearConsentCache } = require("../middlewares/authMiddleware");

const MOD_ALLOWED_CONFIG_KEYS = new Set(["marquee", "index_carousel", "navbar_banners"]);

const podeAcessarChave = (roleId, key) => roleId <= 5 || MOD_ALLOWED_CONFIG_KEYS.has(key);

async function listarConfigs() {
  const configs = await SystemConfig.findAll();
  return { status: 200, body: configs };
}

async function obterConfig(key, roleId) {
  if (!podeAcessarChave(roleId, key)) {
    return { status: 403, body: { message: "Acesso negado: nível de privilégio insuficiente" } };
  }
  const config = await SystemConfig.findOne({ where: { key } });
  if (!config) return { status: 404, body: { message: "Configuração não encontrada" } };
  return { status: 200, body: config };
}

async function definirConfig(key, value, description = null) {
  const [config, created] = await SystemConfig.findOrCreate({
    where: { key },
    defaults: { value, description }
  });
  if (!created) {
    config.value = value;
    if (description) config.description = description;
    await config.save();
  }
  systemConfigMiddleware.clearCache();
  return config;
}

async function salvarConfig(roleId, { key, value, description } = {}) {
  if (!key || value === undefined) return { status: 400, body: { message: "Chave e valor são obrigatórios" } };
  if (!podeAcessarChave(roleId, key)) {
    return { status: 403, body: { message: "Acesso negado: nível de privilégio insuficiente para alterar esta configuração" } };
  }

  const config = await definirConfig(key, value, description);
  return { status: 200, body: { message: "Configuração salva com sucesso", config } };
}

async function obterDocumentoLegal() {
  const latestDoc = await LegalDocument.findOne({ order: [["version", "DESC"]] });
  return { status: 200, body: latestDoc || { version: 0, termsText: "", privacyText: "" } };
}

async function salvarDocumentoLegal({ termsText, privacyText, incrementVersion } = {}) {
  const latestDoc = await LegalDocument.findOne({ order: [["version", "DESC"]] });
  let newVersion = latestDoc ? latestDoc.version : 0;

  if (incrementVersion || newVersion === 0) {
    newVersion++;
    await LegalDocument.create({ version: newVersion, termsText, privacyText });
  } else {
    await latestDoc.update({ termsText, privacyText });
  }

  clearConsentCache();
  return { status: 200, body: { message: "Termos salvos com sucesso", version: newVersion } };
}

async function sincronizarArquivos() {
  const result = await runGarbageCollector();
  if (result && !result.error) {
    return { status: 200, body: { message: "Sincronização iniciada/concluída com sucesso", details: result } };
  }
  return { status: 500, body: { message: "Erro ao executar o Garbage Collector", error: result?.error } };
}

module.exports = {
  definirConfig,
  listarConfigs,
  obterConfig,
  salvarConfig,
  obterDocumentoLegal,
  salvarDocumentoLegal,
  sincronizarArquivos
};

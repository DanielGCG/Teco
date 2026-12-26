const crypto = require("crypto");
const { Op } = require("sequelize");
const { Pet, Item, PetInventory, User, SystemConfig, sequelize } = require("../models");
const systemConfigMiddleware = require("../middlewares/systemConfigMiddleware");
const { createNotification, sendPushIfOffline } = require("./notificationService");
const { definirConfig } = require("./configService");
const { sanitizeImageUrl } = require("../utils/sanitize");
const {
  STATUS_CONFIG,
  TIPOS_ITEM,
  CATEGORIAS_FALA,
  limitar,
  aplicarDecaimento,
  obterInfoResgate,
  avaliarAlertas,
  montarUiPet,
  obterMensagemMorte,
  formatarIdadePet,
  formatarDataHoraPtBr
} = require("../domain/pet/rules");

const CHAVES_FALA_VALIDAS = new Set(CATEGORIAS_FALA.map((c) => c.chave));

// ==================== Helpers internos ====================

function parseJsonConfig(systemConfig, chave, padrao) {
  try {
    return systemConfig?.[chave] ? JSON.parse(systemConfig[chave]) : padrao;
  } catch {
    return padrao;
  }
}

function parseObjetoConfig(systemConfig, chave, padrao) {
  const parsed = parseJsonConfig(systemConfig, chave, padrao);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : padrao;
}

const respostaPet = (pet, status = 200, extra = {}, { acao = null, somAcao = null, systemConfig = null } = {}) => ({
  status,
  body: {
    pet: { publicid: pet.publicid, nome: pet.name },
    ui: montarUiPet(pet, {
      agora: new Date(),
      acao,
      somAcao,
      falas: parseObjetoConfig(systemConfig, "gotchi_speeches", {}),
      presenteExtra: parseObjetoConfig(systemConfig, "gotchi_bonus_claim", null)
    }),
    ...extra
  }
});

async function entregarItensAoPet(petId, entradas) {
  const publicIds = entradas.map((r) => r.publicid).filter(Boolean);
  const nomes = entradas.map((r) => !r.publicid && (r.nome || r.name)).filter(Boolean);
  const whereOr = [];
  if (publicIds.length) whereOr.push({ publicid: { [Op.in]: publicIds } });
  if (nomes.length) whereOr.push({ name: { [Op.in]: nomes } });

  const itens = whereOr.length ? await Item.findAll({ where: { [Op.or]: whereOr } }) : [];
  const porPublicId = new Map(itens.map((i) => [i.publicid, i]));
  const porNome = new Map(itens.map((i) => [i.name, i]));

  for (const entrada of entradas) {
    const qtd = parseInt(entrada.quantidade ?? entrada.quantity, 10);
    const nome = entrada.nome || entrada.name;
    const item = (entrada.publicid && porPublicId.get(entrada.publicid)) || (nome && porNome.get(nome));
    if (item && qtd > 0) {
      const [inv] = await PetInventory.findOrCreate({
        where: { petId, itemId: item.id },
        defaults: { quantity: 0 }
      });
      await inv.increment("quantity", { by: qtd });
    }
  }
}

async function buscarPetAtual(userId) {
  return Pet.findOne({
    where: { userId, dead: false },
    order: [["id", "DESC"]],
    include: [{
      model: PetInventory,
      as: "inventory",
      include: [{ model: Item, as: "item" }]
    }]
  });
}

async function carregarPetVivo(userId, agora = new Date()) {
  const pet = await buscarPetAtual(userId);
  if (!pet) return { erro: { status: 404, body: { erro: "Pet não encontrado." } } };

  aplicarDecaimento(pet, agora);
  if (pet.dead) {
    await pet.save();
    return { erro: respostaPet(pet, 409, { erro: "Esse pet morreu. Adote um novo para continuar." }) };
  }
  return { pet };
}

// ==================== Casos de uso (API) ====================

async function obterPet(userId, systemConfig = null) {
  const pet = await buscarPetAtual(userId);
  if (!pet) {
    const qtdMortos = await Pet.count({ where: { userId, dead: true } });
    return { status: 200, body: { existe: false, qtdMortos } };
  }

  const estavaDormindo = !!pet.sleeping;
  aplicarDecaimento(pet, new Date());
  if (pet.dead || (estavaDormindo && !pet.sleeping)) await pet.save();
  return respostaPet(pet, 200, { existe: true }, { systemConfig });
}

async function adotarPet(userId, { nome, imageurl } = {}, systemConfig = null) {
  if (!nome || typeof nome !== "string" || !nome.trim()) {
    return { status: 400, body: { erro: "O nome do pet é obrigatório." } };
  }

  const existente = await buscarPetAtual(userId);
  if (existente) {
    aplicarDecaimento(existente, new Date());
    await existente.save();
    return respostaPet(existente, 409, {
      erro: "Você já tem um pet vivo. Cuide dele antes de adotar outro.",
      existe: true
    }, { systemConfig });
  }

  const criado = await Pet.create({
    userId,
    name: nome.trim().slice(0, 50),
    imageurl: sanitizeImageUrl(imageurl)
  });
  criado.setDataValue("inventory", []);
  return respostaPet(criado, 201, { existe: true }, { systemConfig });
}

async function editarPet(userId, { nome, imageurl } = {}, systemConfig = null) {
  const { pet, erro } = await carregarPetVivo(userId);
  if (erro) return erro;

  if (nome !== undefined) {
    if (typeof nome !== "string" || !nome.trim()) {
      return { status: 400, body: { erro: "O nome do pet não pode ficar vazio." } };
    }
    pet.name = nome.trim().slice(0, 50);
  }
  if (imageurl !== undefined) pet.imageurl = sanitizeImageUrl(imageurl);

  await pet.save();
  return respostaPet(pet, 200, {}, { systemConfig });
}

async function resgatarPacoteDiario(userId, systemConfig) {
  const agora = new Date();
  const { pet, erro } = await carregarPetVivo(userId, agora);
  if (erro) return erro;

  const { disponivel, cicloChave } = obterInfoResgate(pet, agora);
  if (!disponivel) return respostaPet(pet, 409, { erro: "Resgate já realizado neste ciclo." }, { systemConfig });

  const [resgatado] = await Pet.update(
    { lastDailyClaim: cicloChave },
    { where: { id: pet.id, [Op.or]: [{ lastDailyClaim: null }, { lastDailyClaim: { [Op.ne]: cicloChave } }] } }
  );
  if (!resgatado) return respostaPet(pet, 409, { erro: "Resgate já realizado neste ciclo." }, { systemConfig });
  pet.lastDailyClaim = cicloChave;

  const itensPacote = parseJsonConfig(systemConfig, "gotchi_daily_claim", []);
  await entregarItensAoPet(pet.id, Array.isArray(itensPacote) ? itensPacote : []);

  await pet.save();
  return respostaPet(await buscarPetAtual(userId), 200, {}, { acao: "resgatar", systemConfig });
}

async function resgatarPresenteExtra(userId, systemConfig) {
  const agora = new Date();
  const { pet, erro } = await carregarPetVivo(userId, agora);
  if (erro) return erro;

  const { cicloChave } = obterInfoResgate(pet, agora);
  let itensPresente = null;
  let presenteAtualizado = null;

  const resultadoTx = await sequelize.transaction(async (t) => {
    const row = await SystemConfig.findOne({ where: { key: "gotchi_bonus_claim" }, lock: t.LOCK.UPDATE, transaction: t });
    if (!row) return { erro: "Nenhum presente extra disponível no momento." };

    let presente;
    try { presente = JSON.parse(row.value); } catch { presente = null; }
    if (!presente || presente.cicloChave !== cicloChave || !Array.isArray(presente.itens) || !presente.itens.length) {
      return { erro: "Este presente extra já expirou." };
    }
    if (presente.usuarioAlvoId && presente.usuarioAlvoId !== userId) {
      return { erro: "Este presente extra não está disponível para o seu pet." };
    }
    const resgatadoPor = Array.isArray(presente.resgatadoPor) ? presente.resgatadoPor : [];
    if (resgatadoPor.includes(userId)) {
      return { erro: "Você já resgatou este presente extra." };
    }

    resgatadoPor.push(userId);
    presente.resgatadoPor = resgatadoPor;
    row.value = JSON.stringify(presente);
    await row.save({ transaction: t });
    itensPresente = presente.itens;
    presenteAtualizado = presente;
    return { ok: true };
  });

  if (resultadoTx.erro) return respostaPet(pet, 409, { erro: resultadoTx.erro }, { systemConfig });

  systemConfigMiddleware.clearCache();
  await entregarItensAoPet(pet.id, itensPresente);
  await pet.save();

  const proximoConfig = { ...(systemConfig || {}), gotchi_bonus_claim: JSON.stringify(presenteAtualizado) };
  return respostaPet(await buscarPetAtual(userId), 200, {}, { acao: "resgatar", systemConfig: proximoConfig });
}

async function usarItem(userId, itemPublicId, systemConfig = null) {
  const { pet, erro } = await carregarPetVivo(userId);
  if (erro) return erro;

  if (pet.sleeping) return respostaPet(pet, 409, { erro: "Seu pet está dormindo." }, { systemConfig });

  const inv = (pet.inventory || []).find((i) => i.item?.publicid === itemPublicId);
  if (!inv || inv.quantity < 1) return respostaPet(pet, 409, { erro: "Item insuficiente no estoque." }, { systemConfig });

  const [usado] = await PetInventory.update(
    { quantity: sequelize.literal("quantity - 1") },
    { where: { petId: pet.id, itemId: inv.itemId, quantity: { [Op.gte]: 1 } } }
  );
  if (!usado) return respostaPet(pet, 409, { erro: "Item insuficiente no estoque." }, { systemConfig });

  inv.quantity -= 1;
  const meta = TIPOS_ITEM[inv.item.type];
  if (meta) pet[meta.chaveStatus] = limitar(pet[meta.chaveStatus] + inv.item.value);

  await pet.save();
  return respostaPet(pet, 200, {}, { acao: inv.item.type, somAcao: inv.item.soundurl || null, systemConfig });
}

async function alternarSono(userId, systemConfig = null) {
  const { pet, erro } = await carregarPetVivo(userId);
  if (erro) return erro;

  pet.sleeping = !pet.sleeping;
  await pet.save();
  return respostaPet(pet, 200, {}, { acao: pet.sleeping ? "dormir" : "acordar", systemConfig });
}

async function listarCemiterio(systemConfig = null) {
  const falas = parseObjetoConfig(systemConfig, "gotchi_speeches", {});
  const mortos = await Pet.findAll({
    where: { dead: true },
    include: [{ model: User, as: "owner", attributes: ["username"] }],
    order: [["diedAt", "DESC"], ["id", "DESC"]]
  });

  const pets = mortos.map((pet) => ({
    publicid: pet.publicid,
    nome: pet.name,
    dono: pet.owner?.username || null,
    imageurl: pet.imageurl || null,
    textoMorte: obterMensagemMorte(pet, falas),
    morreuEmTexto: pet.diedAt ? formatarDataHoraPtBr(pet.diedAt) : "-",
    idadeTexto: formatarIdadePet(pet.createdat, pet.diedAt || new Date())
  }));
  return { status: 200, body: { total: pets.length, pets } };
}

// ==================== Rotina agendada (Cron) ====================

async function verificarPets() {
  const pets = await Pet.findAll({ where: { dead: false } });
  const agora = new Date();
  let falasCron = null;

  async function obterFalasCron() {
    if (!falasCron) {
      const cfg = await SystemConfig.findOne({ where: { key: "gotchi_speeches" }, attributes: ["value"] });
      falasCron = parseObjetoConfig({ gotchi_speeches: cfg?.value }, "gotchi_speeches", {});
    }
    return falasCron;
  }

  for (const pet of pets) {
    const estavaDormindo = !!pet.sleeping;
    aplicarDecaimento(pet, agora);

    if (pet.dead) {
      await pet.save();
      if (!pet.userId) continue;

      const causa = obterMensagemMorte(pet, await obterFalasCron());
      await createNotification({
        userId: pet.userId,
        type: "info",
        title: "Seu BoteGotchi faleceu 🪦",
        body: `O(a) ${pet.name} ${causa} Ele agora descansa no cemitério.`,
        link: "/pet/cemiterio",
        tag: "pet-death"
      });
      continue;
    }

    let alterado = estavaDormindo && !pet.sleeping;

    const infoResgate = obterInfoResgate(pet, agora);
    if (infoResgate.disponivel && pet.claimNotifiedFor !== infoResgate.cicloChave) {
      pet.claimNotifiedFor = infoResgate.cicloChave;
      alterado = true;
      await sendPushIfOffline(pet.userId, {
        tag: "pet-claim",
        title: "Presente para o seu BoteGotchi!",
        body: `O resgate diário de suprimentos do ${pet.name} já está disponível!`,
        icon: "/images/Teco.webp",
        url: "/pet"
      }, { topic: "pet-claim", ttl: 43200 });
    }

    const { deveAvisar, novosAvisos, necessidades, urgencia } = avaliarAlertas(pet);
    if (deveAvisar && necessidades.length > 0) {
      await sendPushIfOffline(pet.userId, {
        tag: "pet-warn",
        title: "Seu BoteGotchi precisa de você!",
        body: `${urgencia}O(a) ${pet.name} está precisando muito de: ${necessidades.join(", ")}`,
        icon: "/images/Teco.webp",
        url: "/pet"
      }, { topic: "pet-warn", ttl: 3600 });
    }

    if (novosAvisos !== pet.warningsSent) {
      pet.warningsSent = novosAvisos;
      alterado = true;
    }

    if (alterado) await pet.save();
  }
}

// ==================== Administração ====================

async function listarItensAdmin() {
  const itens = await Item.findAll({ order: [["type", "ASC"], ["name", "ASC"]] });
  return {
    status: 200,
    body: itens.map((item) => ({
      publicid: item.publicid,
      nome: item.name,
      tipo: item.type,
      tipoRotulo: TIPOS_ITEM[item.type]?.rotulo || item.type,
      valor: item.value,
      imageurl: item.imageurl,
      soundurl: item.soundurl
    }))
  };
}

async function salvarItemAdmin({ publicid, nome, tipo, valor, imageurl, soundurl } = {}) {
  const nomeLimpo = typeof nome === "string" ? nome.trim().slice(0, 64) : "";
  const valorNum = parseInt(valor, 10);

  if (!nomeLimpo) return { status: 400, body: { erro: "Nome do item é obrigatório." } };
  if (!TIPOS_ITEM[tipo]) return { status: 400, body: { erro: "Tipo de item inválido." } };
  if (isNaN(valorNum) || valorNum < -100 || valorNum > 100 || valorNum === 0) {
    return { status: 400, body: { erro: "O valor do item deve ser entre -100 e 100 (diferente de 0)." } };
  }

  const dados = {
    name: nomeLimpo,
    type: tipo,
    value: valorNum,
    imageurl: sanitizeImageUrl(imageurl),
    soundurl: sanitizeImageUrl(soundurl)
  };
  if (publicid) {
    const [atualizado] = await Item.update(dados, { where: { publicid } });
    if (!atualizado) return { status: 404, body: { erro: "Item não encontrado." } };
  } else {
    await Item.create(dados);
  }
  return { status: 200, body: { sucesso: true } };
}

async function deletarItemAdmin(publicid) {
  await Item.destroy({ where: { publicid } });
  return { status: 200, body: { sucesso: true } };
}

function obterPacoteAdmin(systemConfig) {
  const itens = parseJsonConfig(systemConfig, "gotchi_daily_claim", []);
  return { status: 200, body: { itens: Array.isArray(itens) ? itens : [] } };
}

async function salvarPacoteAdmin(itens) {
  if (!Array.isArray(itens)) {
    return { status: 400, body: { erro: "A configuração do pacote deve ser uma lista." } };
  }
  await definirConfig("gotchi_daily_claim", JSON.stringify(itens), "Resgate diário de itens do BoteGotchi");
  return { status: 200, body: { sucesso: true } };
}

function obterFalasAdmin(systemConfig) {
  return {
    status: 200,
    body: {
      falas: parseObjetoConfig(systemConfig, "gotchi_speeches", {}),
      categorias: CATEGORIAS_FALA
    }
  };
}

async function salvarFalasAdmin(falas) {
  if (!falas || typeof falas !== "object" || Array.isArray(falas)) {
    return { status: 400, body: { erro: "Formato de falas inválido." } };
  }

  const limpas = {};
  for (const [chave, lista] of Object.entries(falas)) {
    if (!CHAVES_FALA_VALIDAS.has(chave) || !Array.isArray(lista)) continue;
    const entradas = lista
      .map((f) => ({
        texto: typeof f?.texto === "string" ? f.texto.trim().slice(0, 160) : "",
        somUrl: sanitizeImageUrl(f?.somUrl)
      }))
      .filter((f) => f.texto);
    if (entradas.length) limpas[chave] = entradas;
  }

  await definirConfig("gotchi_speeches", JSON.stringify(limpas), "Falas e sons do BoteGotchi");
  return { status: 200, body: { sucesso: true } };
}

async function liberarPresenteExtraAdmin({ usuarioAlvoPublicId = null, itens = [] } = {}, io = null) {
  if (!Array.isArray(itens) || !itens.length) {
    return { status: 400, body: { erro: "Adicione pelo menos 1 item ao presente extra." } };
  }

  const itensLimpos = itens
    .map((i) => ({ publicid: i?.publicid || null, nome: i?.nome || "", quantidade: parseInt(i?.quantidade, 10) || 0 }))
    .filter((i) => (i.publicid || i.nome) && i.quantidade > 0);
  if (!itensLimpos.length) {
    return { status: 400, body: { erro: "Itens inválidos para o presente extra." } };
  }

  let usuarioAlvoId = null;
  if (usuarioAlvoPublicId) {
    const alvo = await User.findOne({ where: { publicid: usuarioAlvoPublicId }, attributes: ["id"] });
    if (!alvo) return { status: 404, body: { erro: "Usuário não encontrado." } };
    usuarioAlvoId = alvo.id;
  }

  const { cicloChave } = obterInfoResgate({ lastDailyClaim: null }, new Date());
  const presente = {
    id: crypto.randomUUID(),
    cicloChave,
    usuarioAlvoId,
    itens: itensLimpos,
    resgatadoPor: []
  };

  await definirConfig("gotchi_bonus_claim", JSON.stringify(presente), "Presente extra temporário do BoteGotchi");

  const pets = await Pet.findAll({
    where: { dead: false, ...(usuarioAlvoId ? { userId: usuarioAlvoId } : {}) },
    attributes: ["userId", "name"]
  });

  setImmediate(async () => {
    for (const pet of pets) {
      await createNotification({
        userId: pet.userId,
        type: "info",
        title: "Presente extra no BoteGotchi!",
        body: `Um presente especial por tempo limitado para ${pet.name}! Resgate logo!`,
        link: "/pet",
        io,
        socketType: "pet_bonus_claim",
        tag: "pet-bonus-claim"
      }).catch(() => {});
    }
  });

  return {
    status: 200,
    body: { sucesso: true, mensagem: `Presente extra liberado para ${pets.length} pet(s) vivo(s)!` }
  };
}

async function listarPetsAdmin(systemConfig = null) {
  const falas = parseObjetoConfig(systemConfig, "gotchi_speeches", {});
  const rows = await Pet.findAll({
    include: [
      { model: User, as: "owner", attributes: ["username"] },
      {
        model: PetInventory,
        as: "inventory",
        where: { quantity: { [Op.gt]: 0 } },
        required: false,
        include: [{ model: Item, as: "item", attributes: ["name", "imageurl"] }]
      }
    ]
  });

  const agora = new Date();
  const pets = rows.map((pet) => {
    if (!pet.dead) aplicarDecaimento(pet, agora);
    const status = {};
    let menorStatus = 100;
    for (const { chave } of STATUS_CONFIG) {
      const val = Math.max(0, Math.round(pet[chave]));
      status[chave] = val;
      if (val < menorStatus) menorStatus = val;
    }
    return {
      nome: pet.name,
      dono: pet.owner?.username || "?",
      idadeTexto: formatarIdadePet(pet.createdat, pet.dead && pet.diedAt ? pet.diedAt : agora),
      dormindo: Boolean(pet.sleeping),
      morto: Boolean(pet.dead),
      textoMorte: pet.dead ? obterMensagemMorte(pet, falas) : null,
      morreuEmMs: pet.diedAt ? new Date(pet.diedAt).getTime() : 0,
      menorStatus,
      status,
      inventario: (pet.inventory || [])
        .filter((inv) => inv.item)
        .map((inv) => ({ nome: inv.item.name, imageurl: inv.item.imageurl || null, quantidade: inv.quantity }))
    };
  }).sort((a, b) => (a.morto !== b.morto ? (a.morto ? 1 : -1) : a.morto ? b.morreuEmMs - a.morreuEmMs : a.menorStatus - b.menorStatus));

  return { status: 200, body: { pets } };
}

module.exports = {
  obterPet,
  adotarPet,
  editarPet,
  resgatarPacoteDiario,
  resgatarPresenteExtra,
  usarItem,
  alternarSono,
  listarCemiterio,
  verificarPets,
  listarItensAdmin,
  salvarItemAdmin,
  deletarItemAdmin,
  obterPacoteAdmin,
  salvarPacoteAdmin,
  obterFalasAdmin,
  salvarFalasAdmin,
  liberarPresenteExtraAdmin,
  listarPetsAdmin
};

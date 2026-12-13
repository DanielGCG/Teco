const express = require("express");
const GotchiRouter = express.Router();
const { Op } = require("sequelize");
const { Pet, Item, PetInventory, User, sequelize } = require("../models");
const {
  STAT_CONFIG,
  LOW_LEVEL_THRESHOLD,
  clamp,
  applyDecay,
  formatDateTimePtBr,
  getClaimInfo,
  getDeathMessage,
  formatPetAge,
  getStatusText,
  getSpeechLine
} = require("../utils/petLogic");
const { sanitizeImageUrl } = require("../utils/sanitize");

const ITEM_TYPE_STAT = {
  food: { field: "fome", label: "fome" },
  water: { field: "sede", label: "sede" },
  soap: { field: "limpeza", label: "limpeza" },
  toy: { field: "diversao", label: "diversão" }
};

function buildPetUI(pet, { now = new Date(), actionKey = null } = {}) {
  const claimInfo = getClaimInfo(pet, now);
  const lowest = Math.min(...STAT_CONFIG.map(({ key }) => pet[key]));
  const isSleeping = !!pet.sleeping;
  const speech = getSpeechLine(pet, actionKey);

  const inventory = (pet.inventory || [])
    .filter(inv => inv.quantity > 0 && inv.item)
    .map(({ quantity, item }) => {
      const target = ITEM_TYPE_STAT[item.type];
      return {
        id: item.publicid,
        name: item.name,
        type: item.type,
        imageurl: item.imageurl || null,
        stock: quantity,
        effectText: target ? `+${item.value} ${target.label}` : `+${item.value}`,
        disabled: isSleeping,
        disabledReason: isSleeping ? "Indisponível enquanto dorme" : ""
      };
    });

  return {
    statusText: getStatusText(pet),
    ageLabel: formatPetAge(pet.createdat, pet.dead && pet.diedAt ? pet.diedAt : now),
    imageurl: pet.imageurl || null,
    isDanger: pet.dead || lowest < LOW_LEVEL_THRESHOLD,
    isDead: pet.dead,
    isSleeping,
    speech,
    isSpeechReaction: Boolean(actionKey),
    deathCauseText: pet.dead ? `${pet.name} ${getDeathMessage(pet)}` : "",
    deathDateText: pet.dead && pet.diedAt ? `em ${formatDateTimePtBr(pet.diedAt)}` : "",
    stats: STAT_CONFIG.map(({ key, label }) => {
      const actualValue = Math.round(pet[key]);
      return {
        key,
        label,
        value: Math.max(0, pet[key]),
        valueLabel: `${actualValue}/100`,
        isLow: actualValue < LOW_LEVEL_THRESHOLD
      };
    }),
    inventory,
    claim: {
      canClaim: claimInfo.canClaim,
      label: claimInfo.canClaim ? "Resgatar pacote diário" : "Resgate indisponível",
      availabilityLabel: claimInfo.availabilityLabel,
      disabled: !claimInfo.canClaim
    }
  };
}

function sendPet(res, pet, statusCode = 200, extra = {}, actionKey = null) {
  return res.status(statusCode).json({
    pet: { publicid: pet.publicid, name: pet.name },
    ui: buildPetUI(pet, { now: new Date(), actionKey }),
    ...extra
  });
}

async function getCurrentPet(userId) {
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

/**
 * Carrega o pet vivo do usuário, aplica decay e já responde 404/409
 * se não existir ou tiver morrido neste tick.
 */
async function loadAlivePet(req, res, now = new Date()) {
  const pet = await getCurrentPet(req.user.id);
  if (!pet) {
    res.status(404).json({ error: "Pet não encontrado." });
    return null;
  }
  applyDecay(pet, now);
  if (pet.dead) {
    await pet.save();
    sendPet(res, pet, 409, { error: "Esse pet morreu. Adote um novo para continuar." });
    return null;
  }
  return pet;
}

// GET /api/pet
GotchiRouter.get("/", async (req, res) => {
  try {
    const pet = await getCurrentPet(req.user.id);
    if (!pet) {
      const deadCount = await Pet.count({ where: { userId: req.user.id, dead: true } });
      return res.json({ exists: false, canCreate: true, deadCount });
    }
    const wasSleeping = !!pet.sleeping;
    applyDecay(pet, new Date());
    if (pet.dead || (wasSleeping && !pet.sleeping)) {
      await pet.save();
    }
    return sendPet(res, pet, 200, { exists: true, canCreate: false });
  } catch (err) {
    console.error("[Pet] Erro ao buscar pet:", err);
    return res.status(500).json({ error: "Erro interno ao carregar pet." });
  }
});

// POST /api/pet (adotar)
GotchiRouter.post("/", async (req, res) => {
  try {
    const { name, imageurl } = req.body || {};
    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "O nome do pet é obrigatório." });
    }

    const existing = await getCurrentPet(req.user.id);
    if (existing) {
      applyDecay(existing, new Date());
      await existing.save();
      return sendPet(res, existing, 409, {
        error: "Você já tem um pet vivo. Cuide dele antes de adotar outro.",
        exists: true,
        canCreate: false
      });
    }

    const created = await Pet.create({
      userId: req.user.id,
      name: name.trim().slice(0, 50),
      imageurl: sanitizeImageUrl(imageurl)
    });
    created.setDataValue("inventory", []);
    return sendPet(res, created, 201, { exists: true, canCreate: false });
  } catch (err) {
    console.error("[Pet] Erro ao criar pet:", err);
    return res.status(500).json({ error: "Erro interno ao criar pet." });
  }
});

// PUT /api/pet (editar nome/imagem)
GotchiRouter.put("/", async (req, res) => {
  try {
    const pet = await loadAlivePet(req, res);
    if (!pet) return;

    const { name, imageurl } = req.body || {};
    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ error: "O nome do pet não pode ficar vazio." });
      }
      pet.name = name.trim().slice(0, 50);
    }
    if (imageurl !== undefined) {
      pet.imageurl = sanitizeImageUrl(imageurl);
    }

    await pet.save();
    return sendPet(res, pet, 200, { message: "Pet atualizado com sucesso!" });
  } catch (err) {
    console.error("[Pet] Erro ao editar pet:", err);
    return res.status(500).json({ error: "Erro interno ao atualizar pet." });
  }
});

// POST /api/pet/claim (resgate diário)
GotchiRouter.post("/claim", async (req, res) => {
  try {
    const now = new Date();
    const pet = await loadAlivePet(req, res, now);
    if (!pet) return;

    const { canClaim, cycleKey } = getClaimInfo(pet, now);
    if (!canClaim) {
      return sendPet(res, pet, 409, { error: "Resgate já realizado neste ciclo." });
    }

    const [claimed] = await Pet.update(
      { lastDailyClaim: cycleKey },
      { where: { id: pet.id, [Op.or]: [{ lastDailyClaim: null }, { lastDailyClaim: { [Op.ne]: cycleKey } }] } }
    );
    if (!claimed) return sendPet(res, pet, 409, { error: "Resgate já realizado neste ciclo." });
    pet.lastDailyClaim = cycleKey;

    let claimItems = [];
    try {
      claimItems = req.systemConfig?.gotchi_daily_claim ? JSON.parse(req.systemConfig.gotchi_daily_claim) : [];
    } catch {
      claimItems = [];
    }

    const publicIds = claimItems.map(r => r.publicid).filter(Boolean);
    const names = claimItems.map(r => !r.publicid && r.name).filter(Boolean);
    const whereOr = [];
    if (publicIds.length) whereOr.push({ publicid: { [Op.in]: publicIds } });
    if (names.length) whereOr.push({ name: { [Op.in]: names } });

    const items = whereOr.length ? await Item.findAll({ where: { [Op.or]: whereOr } }) : [];
    const byPublicId = new Map(items.map(i => [i.publicid, i]));
    const byName = new Map(items.map(i => [i.name, i]));

    for (const reward of claimItems) {
      const qty = parseInt(reward.quantity, 10);
      const itemRecord = (reward.publicid && byPublicId.get(reward.publicid)) || (reward.name && byName.get(reward.name));
      if (itemRecord && qty > 0) {
        const [inv] = await PetInventory.findOrCreate({
          where: { petId: pet.id, itemId: itemRecord.id },
          defaults: { quantity: 0 }
        });
        await inv.increment("quantity", { by: qty });
      }
    }

    await pet.save();
    return sendPet(res, await getCurrentPet(req.user.id), 200, { message: "Pacote diário resgatado!" }, "claim");
  } catch (err) {
    console.error("[Pet] Erro no claim:", err);
    return res.status(500).json({ error: "Erro interno ao resgatar itens." });
  }
});

// POST /api/pet/use-item/:publicid
GotchiRouter.post("/use-item/:publicid", async (req, res) => {
  try {
    const pet = await loadAlivePet(req, res);
    if (!pet) return;

    if (pet.sleeping) {
      return sendPet(res, pet, 409, { error: "Seu pet está dormindo." });
    }

    const inv = (pet.inventory || []).find(i => i.item?.publicid === req.params.publicid);
    if (!inv || inv.quantity < 1) {
      return sendPet(res, pet, 409, { error: "Item insuficiente no estoque." });
    }

    const [used] = await PetInventory.update(
      { quantity: sequelize.literal("quantity - 1") },
      { where: { petId: pet.id, itemId: inv.itemId, quantity: { [Op.gte]: 1 } } }
    );
    if (!used) {
      return sendPet(res, pet, 409, { error: "Item insuficiente no estoque." });
    }

    inv.quantity -= 1;
    const target = ITEM_TYPE_STAT[inv.item.type];
    if (target) pet[target.field] = clamp(pet[target.field] + inv.item.value);

    await pet.save();
    return sendPet(res, pet, 200, {}, inv.item.type);
  } catch (err) {
    console.error("[Pet] Erro ao usar item:", err);
    return res.status(500).json({ error: "Erro interno ao usar item." });
  }
});

// POST /api/pet/sleep
GotchiRouter.post("/sleep", async (req, res) => {
  try {
    const pet = await loadAlivePet(req, res);
    if (!pet) return;

    pet.sleeping = !pet.sleeping;
    await pet.save();
    return sendPet(res, pet, 200, {}, pet.sleeping ? "sleep" : "wake");
  } catch (err) {
    console.error("[Pet] Erro ao alternar sono:", err);
    return res.status(500).json({ error: "Erro interno ao atualizar pet." });
  }
});

// GET /api/pet/cemetery (todos os pets falecidos do site)
GotchiRouter.get("/cemetery", async (req, res) => {
  try {
    const deadPets = await Pet.findAll({
      where: { dead: true },
      include: [{ model: User, as: "owner", attributes: ["username"] }],
      order: [["diedAt", "DESC"], ["id", "DESC"]]
    });

    const pets = deadPets.map((pet) => ({
      publicid: pet.publicid,
      name: pet.name,
      owner: pet.owner?.username || null,
      imageurl: pet.imageurl || null,
      deathCause: pet.deathCause,
      deathText: getDeathMessage(pet),
      diedAt: pet.diedAt,
      diedAtLabel: pet.diedAt ? formatDateTimePtBr(pet.diedAt) : "-",
      ageLabel: formatPetAge(pet.createdat, pet.diedAt || new Date()),
      createdat: pet.createdat
    }));
    return res.json({ total: pets.length, pets });
  } catch (err) {
    console.error("[Pet] Erro no cemitério:", err);
    return res.status(500).json({ error: "Erro interno ao carregar cemitério." });
  }
});

module.exports = GotchiRouter;

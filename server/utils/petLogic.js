const CLAIM_RELEASE_HOUR = 15;
const LOW_LEVEL_THRESHOLD = 30;
const SLEEP_RECOVERY_PER_SECOND = 100 / (8 * 3600);
const SLEEP_DECAY_FACTOR = 0.5;

const STAT_CONFIG = [
  { key: "fome", label: "Fome", deathCause: "fome", decayPerSecond: 100 / (24 * 3600) },
  { key: "sede", label: "Sede", deathCause: "sede", decayPerSecond: 100 / (20 * 3600) },
  { key: "limpeza", label: "Limpeza", deathCause: "limpeza", decayPerSecond: 100 / (36 * 3600) },
  { key: "sono", label: "Sono", deathCause: null, decayPerSecond: 100 / (16 * 3600) },
  { key: "diversao", label: "Diversão", deathCause: "loucura", decayPerSecond: 100 / (16 * 3600) }
];

const DECAY_BY_KEY = Object.fromEntries(STAT_CONFIG.map(s => [s.key, s.decayPerSecond]));

const BRASILIA_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23"
});

const DEATH_MESSAGES = {
  fome: [
    "morreu de fome.",
    "passou fome por muito tempo...",
    "foi visitar a Venezuela e foi de fome fome fome do caralho. 🕊️",
    "só tinha raspa de parede pra comer :(.",
    "virou estrelinha por falta de comida.",
    "no céu tem pão e morreu"
  ],
  sede: [
    "morreu de sede.",
    "secou completamente.",
    "faleceu desidratado...",
    "virou pó por não beber água."
  ],
  limpeza: [
    "morreu por falta de higiene.",
    "se perdeu no meio da sujeira e morreu...",
    "comeu os próprios estafilococos e morreu...",
    "foi levado pelo lixão da vida..."
  ],
  loucura: [
    "enlouqueceu por falta de diversão.",
    "morreu de tédio agudo...",
    "perdeu a sanidade...",
    "virou betinha e morreu.",
    "foi de arrasta pra cima por falta de scrollada."
  ]
};

const SPEECH_LINES = {
  sleeping: [
    "Zzz... to não...",
    "Zzz... só mais 5 minutinhos...",
    "Zzz... mimindo gostoso...",
    "Zzz... uber não chegou ainda...",
    "Zzz... miwiwiwiwiwiw...",
    "Zzz... snore snore..."
  ],
  critical: {
    fome: [
      "SOCORRO! To morrendo de fome!",
      "Minha barriga tá roncando alto...",
      "Poderia comer um cavalo agora slc 💀",
      "Me dá comida carlh0",
      "0 gramas na tela :sob:",
      "To cagado de fome"
    ],
    sede: [
      "MIM DÁ ÁGUA",
      "To seco...",
      "Minha garganta tá esturricada!",
      "Colocaram datacenter na minha casa, me da agua"
    ],
    limpeza: [
      "To pôdi...",
      "To fazendo cosplay de cascão",
      "To imundo, me deixa tomar banho",
      "Me caguei todo"
    ],
    sono: [
      "Caindo duro aqui de sono",
      "D̮̝̞̐̅Ĕ̫̱̬͒S̫̑̍̍Ľ̘̰̩͌̿Ī̦̭G̜͑̂Ǎ̯͂ Ă̬̤ L̦̯̰̃̆U̘̎Z̥̐̌̂",
      "Tô quase desmaiando de cansaço..."
    ],
    diversao: [
      "Virei amigo das pedras",
      "TAMO VIVENDO NUMA DITADU-",
      "Eu to bem.... H̪̝̰̃̌A̬̿̃̂Ḧ̘̝̊A̪͗H̪̥̙̆S̤̐͒Ȃ̰Ĥ̖̫̓D̪͑S̬̠̖̐A̮̜̱̍H̦̮̬̍̂D̫̍̂̿S̠̘͗̊̄A̗̘̭̐̐S̗̮͊̍D̥͑͂͌"
    ]
  },
  low: {
    fome: [
      "Nada pra comer nessa casa...",
      "O que tem pra comer hoje?",
      "Queria um papoi",
      "Mequizinho agr era dentro",
      "Bó bandecar?"
    ],
    sede: [
      "Hmmm que sede",
      "Me dá aguinha ai",
      "Já ouviu falar em hidratação???"
    ],
    limpeza: [
      "Tô precisando de um banhinho...",
      "Tô meio sujinho",
      "Cadê o sabão de coco?"
    ],
    sono: [
      "*bocejo* Tô cansadinho...",
      "Era só uma sonequinha de 30 minutos.",
      "Já tá quase na hora de mimir..."
    ],
    diversao: [
      "Tô meio entediado...",
      "Bó jogar vavá?",
      "Vem pro roblox!",
      "Daria um among né?",
      "Bora fazer alguma coisa!!!"
    ]
  },
  happy: [
    "Tô me sentindo muito bem hoje!",
    "Obrigado por cuidar tão bem de mim <3",
    "Que dia bom pra existir!",
    "Tô felizão! >:)"
  ],
  neutral: [
    "De boa",
    "Tudo tranquilo no Boteco.",
    "Ferb, o que vamos fazer hoje?",
    "Tô de olho em você O_o"
  ],
  actions: {
    food: ["Hummm, que delícia!", "Nham nham!", "Agora sim, buchin chei!", "Cuscus tá pronto!"],
    water: ["Glub glub!", "Refrescante!", "Hidratado com sucesso!"],
    soap: ["Cheirosinho e brilhando!", "Banho tomado!", "Agora tô limpinho!"],
    toy: ["Ebaaa! Muito divertido!", "Haha, adorei brincar!", "Mais! Mais!"],
    sleep: ["Boa noite... zzz", "Indo tirar um cochilo de 30min...", "Bons sonhos pra mim!"],
    wake: ["Bom dia!", "OINHE BOM DIA!", "Acordei bbs!", "Dormi igual uma pedra!"],
    claim: ["Oba, chegou encomenda da shopee!", "Mimos!", "*MERCADO LIVRE*"]
  }
};

function clamp(value) {
  return Math.max(-100, Math.min(100, value));
}

function getDeathMessage(pet) {
  const messages = pet?.deathCause ? DEATH_MESSAGES[pet.deathCause] : null;
  if (!messages?.length) return "morreu.";
  return messages[pet.id % messages.length];
}

function formatPetAge(createdAt, endDate = new Date()) {
  if (!createdAt) return "recém-nascido";
  const diffMs = Math.max(0, new Date(endDate).getTime() - new Date(createdAt).getTime());
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (totalHours < 1) return "menos de 1 hora";
  if (totalHours < 24) return `${totalHours} ${totalHours === 1 ? "hora" : "horas"}`;
  const days = Math.floor(totalHours / 24);
  return `${days} ${days === 1 ? "dia" : "dias"}`;
}

function getStatusText(pet) {
  if (pet.dead) return `${pet.name} ${getDeathMessage(pet)}`;
  if (pet.sleeping) return `${pet.name} está dormindo...`;
  const values = STAT_CONFIG.map(({ key }) => pet[key]);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const lowest = Math.min(...values);
  if (lowest < 25) return `${pet.name} precisa de atenção!`;
  if (avg > 65) return `${pet.name} está ótimo!`;
  return `${pet.name} está mais ou menos...`;
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Retorna uma fala coerente com a ação recém-feita ou com o estado atual do pet.
 */
function getSpeechLine(pet, actionKey = null) {
  if (pet.dead) return null;
  if (actionKey && SPEECH_LINES.actions[actionKey]) {
    return pickRandom(SPEECH_LINES.actions[actionKey]);
  }
  if (pet.sleeping) return pickRandom(SPEECH_LINES.sleeping);

  const sorted = STAT_CONFIG
    .map(({ key }) => ({ key, value: pet[key] }))
    .sort((a, b) => a.value - b.value);

  const worst = sorted[0];
  if (worst.value < 10) {
    return pickRandom(SPEECH_LINES.critical[worst.key] || SPEECH_LINES.neutral);
  }
  if (worst.value < LOW_LEVEL_THRESHOLD + 15) {
    return pickRandom(SPEECH_LINES.low[worst.key] || SPEECH_LINES.neutral);
  }

  const avg = sorted.reduce((acc, s) => acc + s.value, 0) / sorted.length;
  return pickRandom(avg > 65 ? SPEECH_LINES.happy : SPEECH_LINES.neutral);
}

function applyDecay(pet, now = new Date()) {
  if (pet.dead) return pet;

  const lastUpdateDate = new Date(pet.lastUpdate);
  const elapsedSeconds = (now.getTime() - lastUpdateDate.getTime()) / 1000;
  if (elapsedSeconds <= 0) return pet;

  let earliestDeathSec = Infinity;
  let deathCause = null;

  const trackDeath = (cause, initialValue, decayRate) => {
    if (!cause || decayRate <= 0) return;
    const secondsToDie = (initialValue + 100) / decayRate;
    if (secondsToDie <= elapsedSeconds && secondsToDie < earliestDeathSec) {
      earliestDeathSec = Math.max(0, secondsToDie);
      deathCause = cause;
    }
  };

  if (pet.sleeping) {
    const oldFome = pet.fome;
    const oldSede = pet.sede;
    const fomeRate = DECAY_BY_KEY.fome * SLEEP_DECAY_FACTOR;
    const sedeRate = DECAY_BY_KEY.sede * SLEEP_DECAY_FACTOR;

    pet.sono = clamp(pet.sono + SLEEP_RECOVERY_PER_SECOND * elapsedSeconds);
    pet.fome = clamp(oldFome - fomeRate * elapsedSeconds);
    pet.sede = clamp(oldSede - sedeRate * elapsedSeconds);

    trackDeath("fome", oldFome, fomeRate);
    trackDeath("sede", oldSede, sedeRate);

    if (pet.sono >= 100) pet.sleeping = false;
  } else {
    for (const { key, deathCause: cause, decayPerSecond: rate } of STAT_CONFIG) {
      const oldValue = pet[key];
      pet[key] = clamp(oldValue - rate * elapsedSeconds);
      trackDeath(cause, oldValue, rate);
    }
  }

  if (earliestDeathSec !== Infinity) {
    pet.dead = true;
    pet.diedAt = new Date(lastUpdateDate.getTime() + earliestDeathSec * 1000);
    pet.deathCause = deathCause;
    pet.sleeping = false;
  }

  pet.lastUpdate = now;
  return pet;
}

// Helpers de tempo (horário de Brasília)
function getBrasiliaDateParts(now = new Date()) {
  const map = {};
  for (const part of BRASILIA_FMT.formatToParts(now)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    hour: Number(map.hour)
  };
}

function shiftDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

function formatDateTimePtBr(dateLike) {
  return dateLike ? new Date(dateLike).toLocaleString("pt-BR") : "";
}

function getClaimInfo(pet, now = new Date()) {
  const { dateKey, hour } = getBrasiliaDateParts(now);
  const cycleKey = hour < CLAIM_RELEASE_HOUR ? shiftDateKey(dateKey, -1) : dateKey;
  const canClaim = pet.lastDailyClaim !== cycleKey;
  const diaResgate = hour < CLAIM_RELEASE_HOUR ? "hoje" : "amanhã";

  return {
    cycleKey,
    canClaim,
    availabilityLabel: canClaim
      ? "Resgate disponível!"
      : `Próximo resgate ${diaResgate} às ${CLAIM_RELEASE_HOUR}h`
  };
}

module.exports = {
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
};

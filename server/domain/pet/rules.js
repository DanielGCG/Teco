const HORA_LIBERACAO_RESGATE = 15;
const LIMITE_STATUS_BAIXO = 30;
const RECUPERACAO_SONO_POR_SEG = 100 / (8 * 3600);
const FATOR_DECAIMENTO_DORMINDO = 0.5;

const STATUS_CONFIG = [
  { chave: "fome",     rotulo: "Fome",     necessidade: "comida",  causaMorte: "fome",    decaimentoPorSeg: 100 / (24 * 3600) },
  { chave: "sede",     rotulo: "Sede",     necessidade: "água",    causaMorte: "sede",    decaimentoPorSeg: 100 / (20 * 3600) },
  { chave: "limpeza",  rotulo: "Limpeza",  necessidade: "banho",   causaMorte: "limpeza", decaimentoPorSeg: 100 / (36 * 3600) },
  { chave: "sono",     rotulo: "Sono",     necessidade: "dormir",  causaMorte: null,      decaimentoPorSeg: 100 / (16 * 3600) },
  { chave: "diversao", rotulo: "Diversão", necessidade: "brincar", causaMorte: "loucura", decaimentoPorSeg: 100 / (16 * 3600) }
];

const TIPOS_ITEM = {
  comida:    { rotulo: "Comida",    chaveStatus: "fome",     rotuloStatus: "fome" },
  bebida:    { rotulo: "Bebida",    chaveStatus: "sede",     rotuloStatus: "sede" },
  sabao:     { rotulo: "Sabão",     chaveStatus: "limpeza",  rotuloStatus: "limpeza" },
  brinquedo: { rotulo: "Brinquedo", chaveStatus: "diversao", rotuloStatus: "diversão" }
};

const CATEGORIAS_FALA = [
  { chave: "feliz",            rotulo: "Feliz" },
  { chave: "normal",           rotulo: "Normal" },
  { chave: "dormindo",         rotulo: "Dormindo" },
  { chave: "baixo_fome",       rotulo: "Fome baixa" },
  { chave: "baixo_sede",       rotulo: "Sede baixa" },
  { chave: "baixo_limpeza",    rotulo: "Limpeza baixa" },
  { chave: "baixo_sono",       rotulo: "Sono baixo" },
  { chave: "baixo_diversao",   rotulo: "Diversão baixa" },
  { chave: "critico_fome",     rotulo: "Fome crítica" },
  { chave: "critico_sede",     rotulo: "Sede crítica" },
  { chave: "critico_limpeza",  rotulo: "Limpeza crítica" },
  { chave: "critico_sono",     rotulo: "Sono crítico" },
  { chave: "critico_diversao", rotulo: "Diversão crítica" },
  { chave: "acao_comida",      rotulo: "Ação: Comida" },
  { chave: "acao_bebida",      rotulo: "Ação: Bebida" },
  { chave: "acao_sabao",       rotulo: "Ação: Sabão" },
  { chave: "acao_brinquedo",   rotulo: "Ação: Brinquedo" },
  { chave: "acao_dormir",      rotulo: "Ação: Dormir" },
  { chave: "acao_acordar",     rotulo: "Ação: Acordar" },
  { chave: "acao_resgatar",    rotulo: "Ação: Resgatar" },
  { chave: "morte_fome",       rotulo: "Morte: Fome" },
  { chave: "morte_sede",       rotulo: "Morte: Sede" },
  { chave: "morte_limpeza",    rotulo: "Morte: Limpeza" },
  { chave: "morte_loucura",    rotulo: "Morte: Loucura" }
];

const DECAIMENTO_POR_CHAVE = Object.fromEntries(STATUS_CONFIG.map((s) => [s.chave, s.decaimentoPorSeg]));

const FORMATO_BRASILIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23"
});

const limitar = (valor) => Math.max(-100, Math.min(100, valor));

function obterPartesDataBrasilia(agora = new Date()) {
  const mapa = {};
  for (const parte of FORMATO_BRASILIA.formatToParts(agora)) {
    if (parte.type !== "literal") mapa[parte.type] = parte.value;
  }
  return { dataChave: `${mapa.year}-${mapa.month}-${mapa.day}`, hora: Number(mapa.hour) };
}

function deslocarDataChave(dataChave, deltaDias) {
  const [ano, mes, dia] = dataChave.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia + deltaDias)).toISOString().slice(0, 10);
}

function sortearMensagemMorte(causaMorte, falas = null) {
  const lista = causaMorte ? falas?.[`morte_${causaMorte}`] : null;
  if (!Array.isArray(lista) || !lista.length) return "morreu.";
  const escolhida = lista[Math.floor(Math.random() * lista.length)];
  return escolhida?.texto || "morreu.";
}

function formatarIdadePet(criadoEm, fim = new Date()) {
  if (!criadoEm) return "recém-nascido";
  const diffMs = Math.max(0, new Date(fim).getTime() - new Date(criadoEm).getTime());
  const horas = Math.floor(diffMs / (1000 * 60 * 60));
  if (horas < 1) return "menos de 1 hora";
  if (horas < 24) return `${horas} ${horas === 1 ? "hora" : "horas"}`;
  const dias = Math.floor(horas / 24);
  return `${dias} ${dias === 1 ? "dia" : "dias"}`;
}

function formatarDataHoraPtBr(data) {
  return data ? new Date(data).toLocaleString("pt-BR") : "";
}

function obterTextoStatus(pet) {
  if (pet.dead) return pet.deathMessage || "morreu.";
  if (pet.sleeping) return "está dormindo...";
  const valores = STATUS_CONFIG.map(({ chave }) => pet[chave]);
  const media = valores.reduce((a, b) => a + b, 0) / valores.length;
  const menor = Math.min(...valores);
  if (menor < 25) return "precisa de atenção!";
  if (media > 65) return "está ótimo!";
  return "está mais ou menos...";
}

function obterInfoResgate(pet, agora = new Date()) {
  const { dataChave, hora } = obterPartesDataBrasilia(agora);
  const cicloChave = hora < HORA_LIBERACAO_RESGATE ? deslocarDataChave(dataChave, -1) : dataChave;
  const disponivel = pet.lastDailyClaim !== cicloChave;
  const diaResgate = hora < HORA_LIBERACAO_RESGATE ? "hoje" : "amanhã";

  return {
    cicloChave,
    disponivel,
    disponibilidadeTexto: disponivel
      ? "Resgate disponível!"
      : `Próximo resgate ${diaResgate} às ${HORA_LIBERACAO_RESGATE}h`
  };
}

function obterInfoPresenteExtra(presente, userId, cicloChave) {
  if (!presente || presente.cicloChave !== cicloChave || !Array.isArray(presente.itens) || !presente.itens.length) {
    return { disponivel: false };
  }
  if (presente.usuarioAlvoId && presente.usuarioAlvoId !== userId) {
    return { disponivel: false };
  }
  if (Array.isArray(presente.resgatadoPor) && presente.resgatadoPor.includes(userId)) {
    return { disponivel: false };
  }
  return {
    disponivel: true,
    rotulo: "Resgatar presente extra",
    disponibilidadeTexto: "Disponível até o próximo ciclo"
  };
}

function aplicarDecaimento(pet, agora = new Date(), falas = null) {
  if (pet.dead) return pet;

  const ultimaAtualizacao = new Date(pet.lastUpdate);
  const segundos = (agora.getTime() - ultimaAtualizacao.getTime()) / 1000;
  if (segundos <= 0) return pet;

  let menorTempoMorte = Infinity;
  let causaMorte = null;

  const registrarMorte = (causa, valorInicial, taxa) => {
    if (!causa || taxa <= 0) return;
    const segAteMorrer = (valorInicial + 100) / taxa;
    if (segAteMorrer <= segundos && segAteMorrer < menorTempoMorte) {
      menorTempoMorte = Math.max(0, segAteMorrer);
      causaMorte = causa;
    }
  };

  if (pet.sleeping) {
    const fomeAnterior = pet.fome;
    const sedeAnterior = pet.sede;
    const taxaFome = DECAIMENTO_POR_CHAVE.fome * FATOR_DECAIMENTO_DORMINDO;
    const taxaSede = DECAIMENTO_POR_CHAVE.sede * FATOR_DECAIMENTO_DORMINDO;

    pet.sono = limitar(pet.sono + RECUPERACAO_SONO_POR_SEG * segundos);
    pet.fome = limitar(fomeAnterior - taxaFome * segundos);
    pet.sede = limitar(sedeAnterior - taxaSede * segundos);

    registrarMorte("fome", fomeAnterior, taxaFome);
    registrarMorte("sede", sedeAnterior, taxaSede);

    if (pet.sono >= 100) pet.sleeping = false;
  } else {
    for (const { chave, causaMorte: causa, decaimentoPorSeg: taxa } of STATUS_CONFIG) {
      const valorAnterior = pet[chave];
      pet[chave] = limitar(valorAnterior - taxa * segundos);
      registrarMorte(causa, valorAnterior, taxa);
    }
  }

  if (menorTempoMorte !== Infinity) {
    pet.dead = true;
    pet.diedAt = new Date(ultimaAtualizacao.getTime() + menorTempoMorte * 1000);
    pet.deathCause = causaMorte;
    pet.deathMessage = sortearMensagemMorte(causaMorte, falas);
    pet.sleeping = false;
  }

  pet.lastUpdate = agora;
  return pet;
}

function avaliarAlertas(pet) {
  const menorFatal = Math.min(...STATUS_CONFIG.filter((s) => s.causaMorte).map((s) => pet[s.chave]));
  const necessidades = STATUS_CONFIG
    .filter((s) => !(s.chave === "sono" && pet.sleeping) && pet[s.chave] < LIMITE_STATUS_BAIXO)
    .map((s) => s.necessidade);

  let deveAvisar = false;
  let novosAvisos = pet.warningsSent;

  if (menorFatal < -80 && pet.warningsSent < 3) {
    deveAvisar = true;
    novosAvisos = 3;
  } else if (menorFatal < 0 && pet.warningsSent < 2) {
    deveAvisar = true;
    novosAvisos = 2;
  } else if (necessidades.length > 0 && pet.warningsSent < 1) {
    deveAvisar = true;
    novosAvisos = 1;
  } else if (necessidades.length === 0) {
    novosAvisos = 0;
  }

  const urgencia = novosAvisos === 3 ? "ÚLTIMO AVISO! " : novosAvisos === 2 ? "AVISO CRÍTICO! " : "";
  return { deveAvisar, novosAvisos, necessidades, urgencia };
}

function sortearFala(pet, falas, acao = null) {
  if (pet.dead || !falas || typeof falas !== "object") return null;

  let categoria;
  if (acao) {
    categoria = `acao_${acao}`;
  } else if (pet.sleeping) {
    categoria = "dormindo";
  } else {
    const ordenados = STATUS_CONFIG
      .map(({ chave }) => ({ chave, valor: pet[chave] }))
      .sort((a, b) => a.valor - b.valor);
    const pior = ordenados[0];
    if (pior.valor < 10) categoria = `critico_${pior.chave}`;
    else if (pior.valor < LIMITE_STATUS_BAIXO + 15) categoria = `baixo_${pior.chave}`;
    else {
      const media = ordenados.reduce((acc, s) => acc + s.valor, 0) / ordenados.length;
      categoria = media > 65 ? "feliz" : "normal";
    }
  }

  const lista = falas[categoria];
  if (!Array.isArray(lista) || !lista.length) return null;
  const escolhida = lista[Math.floor(Math.random() * lista.length)];
  const texto = escolhida?.texto;
  if (!texto) return null;
  return { texto, somUrl: escolhida.somUrl || null };
}

function montarUiPet(pet, { agora = new Date(), acao = null, somAcao = null, falas = null, presenteExtra = null } = {}) {
  const infoResgate = obterInfoResgate(pet, agora);
  const dormindo = !!pet.sleeping;
  const falaEscolhida = sortearFala(pet, falas, acao);
  const infoPresente = obterInfoPresenteExtra(presenteExtra, pet.userId, infoResgate.cicloChave);

  const inventario = (pet.inventory || [])
    .filter((inv) => inv.quantity > 0 && inv.item)
    .map(({ quantity, item }) => {
      const meta = TIPOS_ITEM[item.type];
      const sinal = item.value > 0 ? "+" : "";
      return {
        id: item.publicid,
        nome: item.name,
        tipo: item.type,
        tipoRotulo: meta?.rotulo || item.type,
        imageurl: item.imageurl || null,
        quantidade: quantity,
        efeitoTexto: meta ? `${sinal}${item.value} ${meta.rotuloStatus}` : `${sinal}${item.value}`,
        desabilitado: dormindo,
        motivoDesabilitado: dormindo ? "Indisponível enquanto dorme" : ""
      };
    });

  return {
    textoStatus: obterTextoStatus(pet),
    idadeTexto: formatarIdadePet(pet.createdat, pet.dead && pet.diedAt ? pet.diedAt : agora),
    imageurl: pet.imageurl || null,
    morto: Boolean(pet.dead),
    dormindo,
    fala: falaEscolhida?.texto || null,
    somFala: falaEscolhida?.somUrl || null,
    acao: acao || null,
    somAcao: somAcao || null,
    ehReacao: Boolean(acao),
    textoCausaMorte: pet.dead ? `${pet.name} ${pet.deathMessage || "morreu."}` : "",
    textoDataMorte: pet.dead && pet.diedAt ? `em ${formatarDataHoraPtBr(pet.diedAt)}` : "",
    status: STATUS_CONFIG.map(({ chave, rotulo }) => {
      const valorReal = Math.round(pet[chave]);
      return {
        chave,
        rotulo,
        valor: Math.max(0, pet[chave]),
        valorTexto: `${valorReal}/100`,
        baixo: valorReal < LIMITE_STATUS_BAIXO
      };
    }),
    inventario,
    resgate: {
      disponivel: infoResgate.disponivel,
      desabilitado: !infoResgate.disponivel,
      rotulo: infoResgate.disponivel ? "Resgatar pacote diário" : "Resgate indisponível",
      disponibilidadeTexto: infoResgate.disponibilidadeTexto
    },
    presenteExtra: infoPresente
  };
}

module.exports = {
  STATUS_CONFIG,
  TIPOS_ITEM,
  CATEGORIAS_FALA,
  limitar,
  aplicarDecaimento,
  obterInfoResgate,
  avaliarAlertas,
  montarUiPet,
  formatarIdadePet,
  formatarDataHoraPtBr
};

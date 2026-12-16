// FONTE ÚNICA do desenho do galpão: a prévia do site (previa.js) e o
// resumo em PDF (app/src/resumo-pdf.ts, no servidor) geram planta e corte
// daqui, a partir do mesmo resumoDaFicha — nada de desenho paralelo.
//
// Estilo de peças da prancha de montagem Renovar (referência
// MTG-OROZIMBO-REV00): eixos nomeados, pilares/sapatas identificados,
// vigas de contorno/baldrame, terças, cotas vermelhas e níveis com
// fundação abaixo do térreo. É esquema de solicitação: peça ainda não
// dimensionada aparece sem seção inventada. Galpão pré-moldado: viga
// maciça inclinada apoiada nos pilares — nunca treliça metálica.

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f2 = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const letraEixo = (k) => {
  let n = k + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/** Resumo geométrico a partir da ficha — o mesmo para prévia e PDF. */
export function resumoDaFicha(S) {
  const g = S.galpao || {};
  const largura = g.largura > 0 ? g.largura : 10;
  const comprimento = g.comprimento > 0 ? g.comprimento : 35;
  const altura = g.peDireito > 0 ? g.peDireito : 6;
  const umaAgua = g.telhado?.aguas === 1;
  const inclinacao = g.telhado?.inclinacaoPct > 0 ? g.telhado.inclinacaoPct : 20;
  const adicionais = S.adicionais || {};
  const tecnico = S.tecnico || {};
  const vaosTecnicos = Array.isArray(tecnico.vaosPorticos)
    ? tecnico.vaosPorticos.map(Number).filter((v) => v > 0)
    : [];
  const somaVaos = vaosTecnicos.reduce((s, v) => s + v, 0);
  const nModulosPadrao = Math.max(1, Math.ceil(comprimento / 7.2));
  const espacos = vaosTecnicos.length && Math.abs(somaVaos - comprimento) < 0.05
    ? vaosTecnicos
    : Array.from({ length: nModulosPadrao }, () => comprimento / nModulosPadrao);
  const nModulos = espacos.length;
  const eixosX = [0];
  for (const v of espacos) eixosX.push(eixosX[eixosX.length - 1] + v);
  const mezaninoMarcado = adicionais.mezanino ?? (S.mezanino?.tipo && S.mezanino.tipo !== 'nao');
  const platibandaFaces = {
    esq: S.lados?.esquerda?.platibanda === true,
    dir: S.lados?.direita?.platibanda === true,
    frente: S.lados?.frente?.platibanda === true,
    fundo: S.lados?.fundo?.platibanda === true,
  };
  const temPlatibanda = Object.values(platibandaFaces).some(Boolean);
  const ladoResumo = (nome) => {
    const l = S.lados?.[nome] || {};
    const portoes = Array.isArray(l.portoes) ? l.portoes : [];
    return {
      divisa: l.divisa === true,
      calha: l.calha === true,
      beiral: Number(l.beiral) > 0 ? Number(l.beiral) : 0,
      marquise: Number(l.marquise) > 0 ? Number(l.marquise) : 0,
      portoes: portoes.reduce((s, p) => s + (Number(p?.qtd) || 0), 0),
    };
  };
  const profundidadeFundacao = Number(tecnico.profundidadeBasePilar) > 0
    ? Number(tecnico.profundidadeBasePilar)
    : null;
  const comprimentoInclinado = umaAgua
    ? largura * Math.sqrt(1 + (inclinacao / 100) ** 2)
    : (largura / 2) * Math.sqrt(1 + (inclinacao / 100) ** 2);
  return {
    nVaos: 1,
    vao: largura,
    comprimento,
    altura,
    inclinacao,
    umaAgua,
    // Esquerda/direita de quem olha da rua para o galpão. Caimento
    // esquerda→direita = lado alto na esquerda; sem caimento informado,
    // vale o padrão da v1.0 (esquerda→direita).
    caimentoUmaAgua: umaAgua ? (g.telhado?.caimentoUmaAgua || 'esquerda_para_direita') : null,
    ladoAlto: g.telhado?.caimentoUmaAgua === 'direita_para_esquerda' ? 'dir' : 'esq',
    alturasEixos: umaAgua
      ? (g.telhado?.caimentoUmaAgua === 'direita_para_esquerda'
        ? [altura, altura + largura * (inclinacao / 100)]
        : [altura + largura * (inclinacao / 100), altura])
      : [altura, altura],
    espacos,
    eixosX,
    espIguais: espacos.every((v) => Math.abs(v - espacos[0]) < 0.01),
    espReal: comprimento / nModulos,
    nModulos,
    nPorticos: nModulos + 1,
    tercasAgua: Math.max(2, Math.ceil(comprimentoInclinado / 1.85)),
    pilOitao: largura > 24 ? 3 : largura > 12 ? 2 : 1,
    beiral: Math.max(S.lados?.esquerda?.beiral || 0, S.lados?.direita?.beiral || 0),
    platibanda: temPlatibanda ? { altura: 0.8, faces: platibandaFaces, topo: altura + 0.8 } : null,
    mezanino: mezaninoMarcado
      ? {
          cotas: [Math.min(altura - 1, 3.2)],
          direcao: 'porticos',
          faces: { esq: 'borda', dir: 'borda' },
          hLaje: 0.3,
          largLaje: 1.25,
          pavimentos: 1,
          tipo: S.mezanino?.tipo || 'total',
          de: S.mezanino?.de != null && Number(S.mezanino.de) >= 0 ? Number(S.mezanino.de) : 0,
          ate: Number(S.mezanino?.ate) > 0 ? Number(S.mezanino.ate) : comprimento,
        }
      : { cotas: [] },
    adicionais: {
      piso: adicionais.piso === true,
      baldrame: adicionais.baldrame === true,
      marquise: adicionais.marquise === true,
      anexo: adicionais.anexo === true,
      mezanino: !!mezaninoMarcado,
    },
    baldrame: {
      marcado: adicionais.baldrame === true,
      onde: S.baldrame?.onde || (adicionais.baldrame ? 'perimetro' : null),
      nivel: S.baldrame?.nivel || null,
    },
    lados: {
      frente: ladoResumo('frente'),
      fundo: ladoResumo('fundo'),
      esquerda: ladoResumo('esquerda'),
      direita: ladoResumo('direita'),
    },
    profundidadeFundacao,
    profundidadeDesenho: profundidadeFundacao || 1.75,
    fechamento: [],
    cotasFechamento: [],
  };
}

const HACHURAS = ['fech', 'borda', 'bald'].map((k) => `<pattern id="h-${k}" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" class="h-${k}"/></pattern>`).join('');

function cotaH(x1, x2, y, texto, fonte = 10) {
  const tick = (x) => `<line x1="${x - 4}" y1="${y + 4}" x2="${x + 4}" y2="${y - 4}" class="d-cota-vermelha"/>`;
  return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" class="d-cota-vermelha"/>${tick(x1)}${tick(x2)}` +
    (texto ? `<text x="${(x1 + x2) / 2}" y="${y - 5}" class="d-txt d-txt-vermelho" text-anchor="middle" font-size="${fonte}">${esc(texto)}</text>` : '');
}
function cotaV(x, y1, y2, texto, fonte = 10) {
  const tick = (y) => `<line x1="${x - 4}" y1="${y + 4}" x2="${x + 4}" y2="${y - 4}" class="d-cota-vermelha"/>`;
  return `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" class="d-cota-vermelha"/>${tick(y1)}${tick(y2)}` +
    (texto ? `<text x="${x + 7}" y="${(y1 + y2) / 2 + 4}" class="d-txt d-txt-vermelho" font-size="${fonte}">${esc(texto)}</text>` : '');
}
function simboloNivel(x, y) {
  return `<circle cx="${x}" cy="${y}" r="8" class="d-nivel-circulo"/>` +
    `<path d="M${x},${y - 8} A8,8 0 0,1 ${x + 8},${y} L${x},${y} Z" class="d-nivel-azul"/>` +
    `<path d="M${x},${y + 8} A8,8 0 0,1 ${x - 8},${y} L${x},${y} Z" class="d-nivel-azul"/>`;
}
function marcarNiveis(partes, Y, x0, xr, niveis) {
  let yTxtAnt = Infinity;
  for (const [ct, nome, valor] of [...niveis].sort((a, b) => a[0] - b[0])) {
    const y = Y(ct);
    const yt = Math.min(y, yTxtAnt - 32);
    yTxtAnt = yt;
    partes.push(`<line x1="${x0}" y1="${y}" x2="${xr + 4}" y2="${y}" class="d-nivel"/>`);
    partes.push(simboloNivel(xr + 16, y));
    if (yt !== y) partes.push(`<line x1="${xr + 24}" y1="${y}" x2="${xr + 30}" y2="${yt + 4}" class="d-cota"/>`);
    partes.push(`<text x="${xr + 30}" y="${yt - 2}" class="d-txt" font-size="11">${esc(nome)}</text>`);
    partes.push(`<text x="${xr + 30}" y="${yt + 13}" class="d-txt d-lar" font-size="11">${esc(valor ?? `${ct >= 0 ? '+' : ''}${f2(ct)} m`)}</text>`);
  }
}

/**
 * Corte do pórtico em estilo de peças: pilares nascendo da sapata com
 * cálice abaixo do térreo, viga pré-moldada maciça inclinada, terças,
 * baldrame quando marcado, eixos, cotas vermelhas e níveis.
 */
export function svgPortico(r, c = {}) {
  const larg = r.nVaos * r.vao;
  const i = r.inclinacao / 100;
  const alturas = r.alturasEixos || Array.from({ length: r.nVaos + 1 }, () => r.altura);
  const profundidade = r.profundidadeDesenho > 0 ? r.profundidadeDesenho : 1.75;
  const alta = Math.max(
    r.umaAgua ? Math.max(...alturas) : r.altura + (r.vao / 2) * i,
    r.platibanda ? r.platibanda.topo : 0,
  );
  const W = 820;
  const Hs = 560;
  const mx = 104;
  const mxd = 218;
  const topoDesenho = 76;
  const baseDesenho = 438;
  const esc1 = Math.min((W - mx - mxd) / Math.max(larg, 1), (baseDesenho - topoDesenho) / Math.max(alta + profundidade + 0.7, 1));
  const X = (x) => mx + x * esc1;
  const yTerreo = baseDesenho - profundidade * esc1;
  const Y = (y) => yTerreo - y * esc1;
  const partes = [];
  const pw = clamp(0.34 * esc1, 8, 13);
  const hX = (x) => (r.umaAgua ? r.altura + (r.ladoAlto === 'dir' ? x : larg - x) * i : r.altura);

  partes.push(`<text x="28" y="30" class="d-txt d-titulo" font-size="15">CORTE DO PÓRTICO — ESQUEMA DE PEÇAS</text>`);
  partes.push(`<line x1="28" y1="38" x2="318" y2="38" class="d-cota"/>`);
  partes.push(`<text x="28" y="54" class="d-txt d-lar" font-size="10">sem escala · seções a dimensionar no anteprojeto</text>`);
  partes.push(`<rect x="${X(0) - 58}" y="${Y(0)}" width="${larg * esc1 + 116}" height="${profundidade * esc1}" class="d-solo"/>`);
  for (let x = X(0) - 52; x < X(larg) + 52; x += 18) {
    partes.push(`<line x1="${x}" y1="${Y(0)}" x2="${x - 7}" y2="${Y(0) + 8}" class="d-terreno"/>`);
  }
  for (let k = 0; k <= r.nVaos; k++) {
    const x = X(k * r.vao);
    partes.push(`<line x1="${x}" y1="58" x2="${x}" y2="${Y(-profundidade) + 18}" class="d-eixo"/>`);
    partes.push(`<text x="${x}" y="52" class="d-txt" text-anchor="middle" font-size="11">${!r.umaAgua && r.nVaos === 1 ? (k === 0 ? 1 : 3) : k + 1}</text>`);
  }
  if (!r.umaAgua && r.nVaos === 1) {
    partes.push(`<line x1="${X(larg / 2)}" y1="58" x2="${X(larg / 2)}" y2="${Y(-profundidade) + 18}" class="d-eixo"/>`);
    partes.push(`<text x="${X(larg / 2)}" y="52" class="d-txt" text-anchor="middle" font-size="11">2</text>`);
  }

  const mz = r.mezanino || { cotas: [] };
  const hL = Math.max(4, (mz.hLaje > 0 ? mz.hLaje : 0.3) * esc1);
  const hVm0 = Math.max(4, (c.hVigaMz > 0 ? c.hVigaMz : 0.4) * esc1);
  for (const cota of mz.cotas || []) {
    for (let v = 0; v < r.nVaos; v++) {
      const xa = X(v * r.vao) + pw / 2;
      const xb = X((v + 1) * r.vao) - pw / 2;
      partes.push(`<rect x="${xa}" y="${Y(cota)}" width="${xb - xa}" height="${hL}" class="d-laje"/>`);
      partes.push(`<rect x="${xa}" y="${Y(cota) + hL}" width="${xb - xa}" height="${hVm0}" class="d-viga-mz"/>`);
    }
    partes.push(`<text x="${X(larg / 2)}" y="${Y(cota) - 6}" class="d-txt" text-anchor="middle" font-size="10">MEZANINO</text>`);
  }

  const baldrame = r.baldrame || { marcado: false };
  const baldrameTransversal = baldrame.marcado && ['perimetro', 'frente_fundo'].includes(baldrame.onde || 'perimetro');
  const baldrameLateral = baldrame.marcado && ['perimetro', 'laterais'].includes(baldrame.onde || 'perimetro');
  if (baldrameTransversal) {
    const hB = clamp(0.4 * esc1, 7, 14);
    for (let v = 0; v < r.nVaos; v++) {
      const xa = X(v * r.vao) + pw / 2;
      const xb = X((v + 1) * r.vao) - pw / 2;
      partes.push(`<rect x="${xa}" y="${Y(0) - hB}" width="${xb - xa}" height="${hB}" class="d-baldrame"/>`);
      partes.push(`<text x="${(xa + xb) / 2}" y="${Y(0) - hB - 5}" class="d-txt" text-anchor="middle" font-size="10">V${v + 1} · BALDRAME</text>`);
    }
  }

  const hv = clamp(0.62 * esc1, 9, 18);
  const tercaTick = (x, y) => `<rect x="${x - 2}" y="${y - 7}" width="4" height="7" class="d-terca-corte"/>`;
  if (r.umaAgua) {
    for (let v = 0; v < r.nVaos; v++) {
      const xa = v * r.vao + pw / 2 / esc1;
      const xb = (v + 1) * r.vao - pw / 2 / esc1;
      partes.push(`<polygon points="${X(xa)},${Y(hX(xa)) - hv} ${X(xb)},${Y(hX(xb)) - hv} ${X(xb)},${Y(hX(xb))} ${X(xa)},${Y(hX(xa))}" class="d-tes"/>`);
      const xm = (xa + xb) / 2;
      partes.push(`<text x="${X(xm)}" y="${Y(hX(xm)) - hv / 2 + 4}" class="d-txt" text-anchor="middle" font-size="11">VT${v + 1}</text>`);
      const nT = Math.max(2, r.tercasAgua || 4);
      for (let t = 0; t <= nT; t++) {
        const x = xa + ((xb - xa) * t) / nT;
        partes.push(tercaTick(X(x), Y(hX(x)) - hv));
      }
    }
  } else {
    for (let v = 0; v < r.nVaos; v++) {
      const x0 = v * r.vao;
      const x1 = x0 + r.vao;
      const xm = x0 + r.vao / 2;
      const topo = Y(r.altura);
      const pico = Y(r.altura + (r.vao / 2) * i);
      partes.push(`<polygon points="${X(x0)},${topo - hv} ${X(xm)},${pico - hv} ${X(xm)},${pico} ${X(x0)},${topo}" class="d-tes"/>`);
      partes.push(`<polygon points="${X(xm)},${pico - hv} ${X(x1)},${topo - hv} ${X(x1)},${topo} ${X(xm)},${pico}" class="d-tes"/>`);
      partes.push(`<text x="${X(x0 + r.vao / 4)}" y="${Y(r.altura + (r.vao / 4) * i) - hv / 2 + 4}" class="d-txt" text-anchor="middle" font-size="11">VT${v * 2 + 1}</text>`);
      partes.push(`<text x="${X(x0 + (3 * r.vao) / 4)}" y="${Y(r.altura + (r.vao / 4) * i) - hv / 2 + 4}" class="d-txt" text-anchor="middle" font-size="11">VT${v * 2 + 2}</text>`);
      const nT = Math.max(2, r.tercasAgua || 4);
      for (let t = 0; t <= nT; t++) {
        const xl = x0 + ((r.vao / 2) * t) / nT;
        const xr = xm + ((r.vao / 2) * t) / nT;
        partes.push(tercaTick(X(xl), Y(r.altura + (xl - x0) * i) - hv));
        partes.push(tercaTick(X(xr), Y(r.altura + (x1 - xr) * i) - hv));
      }
    }
  }
  for (const [k, lado] of [[0, 1], [r.nVaos, -1]]) {
    const x = X(k * r.vao);
    partes.push(`<rect x="${lado > 0 ? x + pw / 2 : x - pw / 2 - 11}" y="${Y(alturas[k])}" width="11" height="9" class="d-cal"/>`);
  }

  const plt = r.platibanda;
  const desenharPilarFundacao = (x, h, rotuloP, rotuloS) => {
    const yBase = Y(-profundidade);
    const hSapata = clamp(profundidade * esc1 * 0.42, 18, 34);
    const wBase = clamp(1.55 * esc1, 52, 82);
    const wTopo = clamp(0.72 * esc1, 30, 44);
    const yTopoSapata = yBase - hSapata;
    partes.push(`<polygon points="${x - wBase / 2},${yBase} ${x + wBase / 2},${yBase} ${x + wTopo / 2},${yTopoSapata} ${x - wTopo / 2},${yTopoSapata}" class="d-sap"/>`);
    partes.push(`<rect x="${x - wBase / 2}" y="${yBase - 5}" width="${wBase}" height="5" class="d-sap"/>`);
    const wCalice = clamp(0.62 * esc1, 26, 40);
    const yTopoCalice = Y(0.08);
    partes.push(`<rect x="${x - wCalice / 2}" y="${yTopoCalice}" width="${wCalice}" height="${yTopoSapata - yTopoCalice}" class="d-cal"/>`);
    partes.push(`<rect x="${x - pw / 2}" y="${Y(h)}" width="${pw}" height="${yTopoSapata - Y(h)}" class="d-pil"/>`);
    partes.push(`<circle cx="${x}" cy="${Y(h)}" r="4" class="d-pino"/>`);
    if (baldrameLateral) {
      const hB = clamp(0.4 * esc1, 7, 14);
      partes.push(`<rect x="${x - pw / 2}" y="${Y(0) - hB}" width="${pw}" height="${hB}" class="d-sec-bald"/>`);
    }
    partes.push(`<text x="${x}" y="${yBase + 20}" class="d-txt" text-anchor="middle" font-size="11">${esc(rotuloP)}</text>`);
    partes.push(`<text x="${x}" y="${yBase + 35}" class="d-txt d-lar" text-anchor="middle" font-size="9">${esc(rotuloS)}</text>`);
  };
  for (let k = 0; k <= r.nVaos; k++) {
    const x = X(k * r.vao);
    const h = alturas[k];
    if (plt && ((k === 0 && plt.faces.esq) || (k === r.nVaos && plt.faces.dir))) {
      const pwp = pw * 0.8;
      partes.push(`<rect x="${x - pwp / 2}" y="${Y(h + plt.altura)}" width="${pwp}" height="${Y(h) - Y(h + plt.altura)}" class="d-plat"/>`);
      partes.push(`<text x="${k === 0 ? x - 8 : x + 8}" y="${Y(h + plt.altura) - 4}" class="d-txt d-lar" text-anchor="${k === 0 ? 'end' : 'start'}" font-size="10">platibanda +${f2(h + plt.altura)}</text>`);
    }
    desenharPilarFundacao(x, h, `P${k + 1}`, `S${k + 1}`);
  }
  if (r.pilInt) {
    for (const q of r.pilInt.alturasXs || r.pilInt.alturas.map((h, v) => ({ v, x: r.vao / 2, h }))) {
      desenharPilarFundacao(X(q.v * r.vao + q.x), q.h, 'PI', 'S');
    }
  }
  partes.push(`<line x1="${X(0) - 58}" y1="${Y(0)}" x2="${X(larg) + 58}" y2="${Y(0)}" class="d-terreno-linha"/>`);

  const niveis = [
    [-profundidade, 'FUNDAÇÃO', r.profundidadeFundacao ? `-${f2(profundidade)} m` : 'abaixo do térreo'],
    [0, 'TÉRREO', '0,00 m'],
    ...(mz.cotas || []).map((ct, k) => [ct, `MEZANINO ${k + 1}`, `+${f2(ct)} m`]),
    [r.altura, 'INÍCIO DO CONSOLE', `+${f2(r.altura)} m`],
  ];
  if (r.umaAgua && Math.max(...alturas) > r.altura + 0.01) {
    niveis.push([Math.max(...alturas), 'LADO ALTO', `+${f2(Math.max(...alturas))} m`]);
  }
  if (!r.umaAgua) niveis.push([r.altura + (r.vao / 2) * i, 'CUMEEIRA', `+${f2(r.altura + (r.vao / 2) * i)} m`]);
  marcarNiveis(partes, Y, X(0) - 44, X(larg) + 54, niveis);

  partes.push(cotaV(X(0) - 72, Y(r.altura), Y(0), `${f2(r.altura)} m`));
  if (r.profundidadeFundacao) partes.push(cotaV(X(0) - 72, Y(0), Y(-profundidade), `${f2(profundidade)} m`, 9));
  const yCota = Hs - 28;
  if (!r.umaAgua && r.nVaos === 1) {
    partes.push(cotaH(X(0), X(larg / 2), yCota - 24, f2(larg / 2), 9));
    partes.push(cotaH(X(larg / 2), X(larg), yCota - 24, f2(larg / 2), 9));
  }
  partes.push(cotaH(X(0), X(larg), yCota, `${r.nVaos} × ${f2(r.vao)} m`));
  const xInc = r.umaAgua ? larg / 2 : larg / 4;
  const yInc = r.umaAgua ? hX(xInc) : r.altura + xInc * i;
  partes.push(`<text x="${X(xInc)}" y="${Y(yInc) - hv - 16}" class="d-txt d-txt-vermelho" text-anchor="middle" font-size="11">inclinação ${f2(r.inclinacao)} %</text>`);
  partes.push(`<text x="${X(larg) + 54}" y="${Y(0) + 22}" class="d-txt d-lar" font-size="9">topo do cálice junto ao térreo</text>`);

  return `<svg viewBox="0 0 ${W} ${Hs}" role="img" aria-label="Corte do pórtico em estilo de peças, fundação abaixo do térreo, viga pré-moldada maciça"><defs>${HACHURAS}<marker id="d-ar" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="d-ponta"/></marker></defs>${partes.join('')}</svg>`;
}

const xEixo = (r, k) => (r.eixosX && r.eixosX[k] != null ? r.eixosX[k] : k * r.espReal);
const vaoK = (r, k) => (r.espacos && r.espacos[k] != null ? r.espacos[k] : r.espReal);
const textoVaos = (r) => (r.espIguais === false
  ? `vãos de ${[...new Set(r.espacos.map((x) => f2(x)))].join(', ')} m`
  : `${r.nModulos} módulos de ${f2(r.espReal)} m`);

/**
 * Planta de locação/cobertura em estilo de peças: eixos por letra e
 * número, sapatas sob os pilares identificados, vigas de contorno/
 * baldrame, vigas VT dos pórticos, terças e cotas vermelhas.
 * Frente/rua à esquerda; fundo à direita.
 */
export function svgPlanta(r) {
  const W = 820;
  const larg = r.nVaos * r.vao;
  const comp = r.comprimento;
  const mx = 150;
  const mxd = 150;
  const my = 132;
  const rodape = 142;
  const e = Math.min((W - mx - mxd) / Math.max(comp, 1), 300 / Math.max(larg, 1));
  const Hs = Math.max(430, larg * e + my + rodape);
  const X = (x) => mx + x * e;
  const Y = (y) => my + y * e;
  const p = [];
  const lados = r.lados || {};
  const baldrame = r.baldrame || { marcado: false };

  p.push(`<text x="28" y="30" class="d-txt d-titulo" font-size="15">PLANTA DE LOCAÇÃO / COBERTURA — ESQUEMA DE PEÇAS</text>`);
  p.push(`<line x1="28" y1="38" x2="430" y2="38" class="d-cota"/>`);
  p.push(`<text x="28" y="54" class="d-txt d-lar" font-size="10">sem escala · seções a dimensionar no anteprojeto</text>`);
  p.push(`<rect x="${X(0) - 58}" y="${Y(0)}" width="34" height="${larg * e}" class="d-rua"/>`);
  p.push(`<text x="${X(0) - 41}" y="${Y(larg / 2) - 4}" class="d-txt" text-anchor="middle" font-size="9">RUA</text>`);
  p.push(`<text x="${X(0) - 41}" y="${Y(larg / 2) + 10}" class="d-txt d-lar" text-anchor="middle" font-size="8">frente</text>`);
  if (r.adicionais?.piso) {
    p.push(`<rect x="${X(0)}" y="${Y(0)}" width="${comp * e}" height="${larg * e}" class="d-piso"/>`);
  }
  if (r.mezanino?.cotas?.length) {
    const de = clamp(r.mezanino.de || 0, 0, comp);
    const ate = clamp(r.mezanino.ate || comp, de, comp);
    if (ate > de) {
      p.push(`<rect x="${X(de)}" y="${Y(0)}" width="${(ate - de) * e}" height="${larg * e}" class="d-mez-planta"/>`);
      p.push(`<text x="${X((de + ate) / 2)}" y="${Y(larg / 2)}" class="d-txt" text-anchor="middle" font-size="10">MEZANINO</text>`);
    }
  }

  const linhasY = [0];
  for (let j = 1; j <= r.pilOitao; j++) linhasY.push((j * larg) / (r.pilOitao + 1));
  linhasY.push(larg);
  for (let k = 0; k < r.nPorticos; k++) {
    const x = X(xEixo(r, k));
    p.push(`<line x1="${x}" y1="${Y(0) - 28}" x2="${x}" y2="${Y(larg) + 28}" class="d-eixo"/>`);
    p.push(`<text x="${x}" y="${Y(0) - 36}" class="d-txt" text-anchor="middle" font-size="11">${letraEixo(k)}</text>`);
    p.push(`<text x="${x}" y="${Y(larg) + 44}" class="d-txt" text-anchor="middle" font-size="11">${letraEixo(k)}</text>`);
  }
  linhasY.forEach((y, j) => {
    p.push(`<line x1="${X(0) - 28}" y1="${Y(y)}" x2="${X(comp) + 28}" y2="${Y(y)}" class="d-eixo"/>`);
    p.push(`<text x="${X(0) - 70}" y="${Y(y) + 4}" class="d-txt" text-anchor="end" font-size="11">${j + 1}</text>`);
    p.push(`<text x="${X(comp) + 36}" y="${Y(y) + 4}" class="d-txt" font-size="11">${j + 1}</text>`);
  });

  const nTercas = Math.max(2, r.tercasAgua || 4);
  const posTercas = [];
  if (r.umaAgua) {
    for (let t = 0; t <= nTercas; t++) posTercas.push((larg * t) / nTercas);
  } else {
    for (let t = 0; t <= nTercas; t++) posTercas.push(((larg / 2) * t) / nTercas);
    for (let t = 1; t <= nTercas; t++) posTercas.push(larg / 2 + ((larg / 2) * t) / nTercas);
  }
  posTercas.forEach((y, idx) => {
    p.push(`<line x1="${X(0)}" y1="${Y(y)}" x2="${X(comp)}" y2="${Y(y)}" class="d-terca"/>`);
    if (idx > 0 && idx < posTercas.length - 1 && (posTercas.length <= 13 || idx % 2 === 0)) {
      p.push(`<text x="${X(xEixo(r, Math.min(1, r.nModulos))) + 10}" y="${Y(y) - 3}" class="d-txt d-lar" font-size="8">T${idx}</text>`);
    }
  });
  for (let k = 0; k < r.nPorticos; k++) {
    const x = X(xEixo(r, k));
    p.push(`<rect x="${x - 3}" y="${Y(0)}" width="6" height="${larg * e}" class="d-vt-planta"/>`);
    if (r.nPorticos <= 12 || k % 2 === 0) {
      p.push(`<text x="${x + 6}" y="${Y(0) + 30}" class="d-txt d-lar" font-size="8">VT${k + 1}</text>`);
    }
  }

  const segmentos = [];
  for (let k = 0; k < r.nModulos; k++) segmentos.push({ x1: xEixo(r, k), y1: 0, x2: xEixo(r, k + 1), y2: 0, lado: 'esquerda' });
  for (let j = 0; j < linhasY.length - 1; j++) segmentos.push({ x1: comp, y1: linhasY[j], x2: comp, y2: linhasY[j + 1], lado: 'fundo' });
  for (let k = r.nModulos - 1; k >= 0; k--) segmentos.push({ x1: xEixo(r, k + 1), y1: larg, x2: xEixo(r, k), y2: larg, lado: 'direita' });
  for (let j = linhasY.length - 2; j >= 0; j--) segmentos.push({ x1: 0, y1: linhasY[j + 1], x2: 0, y2: linhasY[j], lado: 'frente' });
  const baldrameNoLado = (lado) => baldrame.marcado && (
    (baldrame.onde || 'perimetro') === 'perimetro' ||
    ((baldrame.onde === 'laterais') && ['esquerda', 'direita'].includes(lado)) ||
    ((baldrame.onde === 'frente_fundo') && ['frente', 'fundo'].includes(lado))
  );
  let nV = 0;
  for (const s of segmentos) {
    const comBaldrame = baldrameNoLado(s.lado);
    p.push(`<line x1="${X(s.x1)}" y1="${Y(s.y1)}" x2="${X(s.x2)}" y2="${Y(s.y2)}" class="${comBaldrame ? 'd-baldrame-planta' : 'd-contorno'}"/>`);
    if (comBaldrame) {
      nV++;
      const xm = X((s.x1 + s.x2) / 2);
      const ym = Y((s.y1 + s.y2) / 2);
      const dx = s.lado === 'frente' ? 34 : s.lado === 'fundo' ? -34 : 0;
      const dy = s.lado === 'esquerda' ? 16 : s.lado === 'direita' ? -8 : 3;
      if (segmentos.length <= 28) p.push(`<text x="${xm + dx}" y="${ym + dy}" class="d-txt" text-anchor="middle" font-size="8">V${nV}</text>`);
    }
  }

  const ladoLinha = (lado, offset, cls) => {
    if (lado === 'frente') return `<line x1="${X(0) + offset}" y1="${Y(0)}" x2="${X(0) + offset}" y2="${Y(larg)}" class="${cls}"/>`;
    if (lado === 'fundo') return `<line x1="${X(comp) + offset}" y1="${Y(0)}" x2="${X(comp) + offset}" y2="${Y(larg)}" class="${cls}"/>`;
    if (lado === 'esquerda') return `<line x1="${X(0)}" y1="${Y(0) + offset}" x2="${X(comp)}" y2="${Y(0) + offset}" class="${cls}"/>`;
    return `<line x1="${X(0)}" y1="${Y(larg) + offset}" x2="${X(comp)}" y2="${Y(larg) + offset}" class="${cls}"/>`;
  };
  for (const nome of ['frente', 'fundo', 'esquerda', 'direita']) {
    const l = lados[nome] || {};
    const sinal = nome === 'frente' || nome === 'esquerda' ? -1 : 1;
    if (l.divisa) p.push(ladoLinha(nome, sinal * 7, 'd-divisa'));
    if (l.calha) p.push(ladoLinha(nome, sinal * 12, 'd-calha'));
    if (l.beiral > 0 || l.marquise > 0) p.push(ladoLinha(nome, sinal * 17, 'd-beiral'));
    if (l.portoes > 0) {
      const qtd = Math.min(l.portoes, 4);
      for (let q = 0; q < qtd; q++) {
        const frac = (q + 1) / (qtd + 1);
        if (nome === 'frente' || nome === 'fundo') {
          const x = nome === 'frente' ? X(0) : X(comp);
          const y = Y(larg * frac);
          p.push(`<rect x="${x - 5}" y="${y - 18}" width="10" height="36" class="d-portao"/>`);
        } else {
          const y = nome === 'esquerda' ? Y(0) : Y(larg);
          const x = X(comp * frac);
          p.push(`<rect x="${x - 18}" y="${y - 5}" width="36" height="10" class="d-portao"/>`);
        }
      }
    }
  }

  const pilares = [];
  for (let k = 0; k < r.nPorticos; k++) pilares.push({ x: xEixo(r, k), y: 0, lado: 'esquerda' });
  for (let j = 1; j < linhasY.length - 1; j++) pilares.push({ x: comp, y: linhasY[j], lado: 'fundo' });
  for (let k = r.nPorticos - 1; k >= 0; k--) pilares.push({ x: xEixo(r, k), y: larg, lado: 'direita' });
  for (let j = linhasY.length - 2; j >= 1; j--) pilares.push({ x: 0, y: linhasY[j], lado: 'frente' });
  const espacamentoMin = Math.min(
    ...r.espacos.map((v) => v * e),
    ...linhasY.slice(1).map((y, j) => (y - linhasY[j]) * e),
  );
  const tamSapata = clamp(espacamentoMin * 0.46, 17, 32);
  pilares.forEach((pil, idx) => {
    const x = X(pil.x);
    const y = Y(pil.y);
    const s = tamSapata;
    const inner = s * 0.46;
    p.push(`<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" class="d-sapata-planta"/>`);
    p.push(`<line x1="${x - s / 2}" y1="${y - s / 2}" x2="${x - inner / 2}" y2="${y - inner / 2}" class="d-sapata-linha"/>`);
    p.push(`<line x1="${x + s / 2}" y1="${y - s / 2}" x2="${x + inner / 2}" y2="${y - inner / 2}" class="d-sapata-linha"/>`);
    p.push(`<line x1="${x - s / 2}" y1="${y + s / 2}" x2="${x - inner / 2}" y2="${y + inner / 2}" class="d-sapata-linha"/>`);
    p.push(`<line x1="${x + s / 2}" y1="${y + s / 2}" x2="${x + inner / 2}" y2="${y + inner / 2}" class="d-sapata-linha"/>`);
    p.push(`<rect x="${x - inner / 2}" y="${y - inner / 2}" width="${inner}" height="${inner}" class="d-cal"/>`);
    p.push(`<rect x="${x - 4}" y="${y - 4}" width="8" height="8" class="d-pil"/>`);
    const rotulo = `P${idx + 1} · S${idx + 1}`;
    let lx = x;
    let ly = y;
    let anchor = 'middle';
    if (pil.lado === 'esquerda') ly = y - s / 2 - 10;
    if (pil.lado === 'direita') ly = y + s / 2 + 18;
    if (pil.lado === 'frente') { lx = x + s / 2 + 6; ly = y + 3; anchor = 'start'; }
    if (pil.lado === 'fundo') { lx = x - s / 2 - 6; ly = y + 3; anchor = 'end'; }
    if (pil.x === 0 && pil.y === 0) { lx = x - 8; ly = y - s / 2 - 6; anchor = 'end'; }
    if (pil.x === comp && pil.y === 0) { lx = x + 8; ly = y - s / 2 - 6; anchor = 'start'; }
    if (pil.x === comp && pil.y === larg) { lx = x + 8; ly = y + s / 2 + 14; anchor = 'start'; }
    if (pil.x === 0 && pil.y === larg) { lx = x - 8; ly = y + s / 2 + 14; anchor = 'end'; }
    p.push(`<text x="${lx}" y="${ly}" class="d-txt" text-anchor="${anchor}" font-size="8.5">${rotulo}</text>`);
  });

  p.push(`<text x="${X(comp / 2)}" y="${Y(0) - 62}" class="d-txt" text-anchor="middle" font-size="10">ESQUERDA</text>`);
  p.push(`<text x="${X(comp / 2)}" y="${Y(larg) + 62}" class="d-txt" text-anchor="middle" font-size="10">DIREITA</text>`);
  p.push(`<text x="${X(0) - 41}" y="${Y(0) - 36}" class="d-txt" text-anchor="middle" font-size="10">FRENTE</text>`);
  p.push(`<text x="${X(comp) + 42}" y="${Y(0) - 36}" class="d-txt" text-anchor="middle" font-size="10">FUNDO</text>`);

  const yC1 = Y(larg) + 86;
  const yC2 = Y(larg) + 108;
  for (let k = 0; k < r.nModulos; k++) {
    const x1 = X(xEixo(r, k));
    const x2 = X(xEixo(r, k + 1));
    p.push(cotaH(x1, x2, yC1, x2 - x1 > 34 ? f2(vaoK(r, k)) : '', x2 - x1 > 52 ? 10 : 8.5));
  }
  p.push(cotaH(X(0), X(comp), yC2, `${f2(comp)} m`));
  const xC1 = X(comp) + 58;
  const xC2 = X(comp) + 80;
  for (let j = 0; j < linhasY.length - 1; j++) {
    p.push(cotaV(xC1, Y(linhasY[j]), Y(linhasY[j + 1]), f2(linhasY[j + 1] - linhasY[j]), 9));
  }
  p.push(cotaV(xC2, Y(0), Y(larg), `${f2(larg)} m`, 9));
  p.push(`<text x="${X(comp / 2)}" y="${Hs - 8}" class="d-txt" text-anchor="middle" font-size="10">${textoVaos(r)} = ${f2(comp)} m · ${r.nPorticos} pórticos · cotas eixo a eixo (m)</text>`);
  return `<svg viewBox="0 0 ${W} ${Hs}" role="img" aria-label="Planta de locação e cobertura em estilo de peças, com eixos, pilares, sapatas, vigas, terças e cotas vermelhas">${p.join('')}</svg>`;
}

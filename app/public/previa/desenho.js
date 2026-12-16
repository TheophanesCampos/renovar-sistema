// FONTE ÚNICA do desenho do galpão: a prévia do site (previa.js) e o
// resumo em PDF (app/src/resumo-pdf.ts, no servidor) geram planta e corte
// daqui, a partir do mesmo resumoDaFicha — nada de desenho paralelo.
// Base reaproveitada da ferramenta de galpões do camposeng-tools
// (galpoes/desenho.js), sem o app.js. Só ilustra; não faz cálculo.
// Galpão PRÉ-MOLDADO: a cobertura é viga/tesoura maciça inclinada apoiada
// nos pilares (console/cálice) — nunca treliça metálica.
// Desenhos em SVG: corte do pórtico, plantas, vista lateral e peças da cobertura. Só ilustram; não fazem cálculo.

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f2 = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f1 = (v) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));


/** Resumo geométrico a partir da ficha — o mesmo para prévia e PDF. */
export function resumoDaFicha(S) {
  const g = S.galpao || {};
  const largura = g.largura > 0 ? g.largura : 10;
  const comprimento = g.comprimento > 0 ? g.comprimento : 35;
  const altura = g.peDireito > 0 ? g.peDireito : 6;
  const umaAgua = g.telhado?.aguas === 1;
  const inclinacao = g.telhado?.inclinacaoPct > 0 ? g.telhado.inclinacaoPct : 20;
  const nModulos = Math.max(1, Math.round(comprimento / 6));
  const adicionais = S.adicionais || {};
  const mezaninoMarcado = adicionais.mezanino ?? (S.mezanino?.tipo && S.mezanino.tipo !== 'nao');
  const platibandaFaces = {
    esq: S.lados?.esquerda?.platibanda === true,
    dir: S.lados?.direita?.platibanda === true,
    frente: S.lados?.frente?.platibanda === true,
    fundo: S.lados?.fundo?.platibanda === true,
  };
  const temPlatibanda = Object.values(platibandaFaces).some(Boolean);
  return {
    nVaos: 1,
    vao: largura,
    comprimento,
    altura,
    inclinacao,
    umaAgua,
    ladoAlto: 'dir',
    alturasEixos: umaAgua ? [altura, altura + largura * (inclinacao / 100)] : [altura, altura],
    espReal: comprimento / nModulos,
    nModulos,
    nPorticos: nModulos + 1,
    tercasAgua: 4,
    pilOitao: largura > 15 ? 2 : 1,
    beiral: Math.max(S.lados?.esquerda?.beiral || 0, S.lados?.direita?.beiral || 0),
    platibanda: temPlatibanda ? { altura: 0.8, faces: platibandaFaces, topo: altura + 0.8 } : null,
    mezanino: mezaninoMarcado
      ? { cotas: [Math.min(altura - 1, 3.2)], direcao: 'porticos', faces: { esq: 'borda', dir: 'borda' }, hLaje: 0.3, largLaje: 1.25, pavimentos: 1 }
      : { cotas: [] },
    fechamento: [],
    cotasFechamento: [],
  };
}

/**
 * Corte do pórtico tipo: duas águas ou uma água, sempre com viga pré-moldada maciça inclinada, pilares com a altura de cada eixo,
 * mezaninos e níveis (cotas a partir do topo do cálice).
 * @param r resumo da geometria (nVaos, vao, altura, inclinacao, umaAgua, ladoAlto, alturasEixos, mezanino)
 * @param c { vento: { wBarl, wSot, Ftopo } } para as setas; hViga, hVigaMz = altura (m) da viga de baldrame/fechamento e
 *          da viga do mezanino, para as seções desenhadas sobre os pilares (opcional)
 */
export function svgPortico(r, c = {}) {
  const Hs = c.secPilar ? 470 : 420, mx = 110, mxd = 190, base = 350;
  const larg = r.nVaos * r.vao, i = r.inclinacao / 100;
  const alturas = r.alturasEixos || Array.from({ length: r.nVaos + 1 }, () => r.altura);
  const alta = Math.max(r.umaAgua ? Math.max(...alturas) : r.altura + (r.vao / 2) * i, r.platibanda ? r.platibanda.topo : 0);
  const esc1 = Math.min(440 / larg, 290 / Math.max(alta + 0.8, 1));
  const W = mx + larg * esc1 + mxd;
  const X = (x) => mx + x * esc1, Y = (y) => base - y * esc1;
  const partes = [];
  const pw = 9;
  const hX = (x) => (r.umaAgua ? r.altura + (r.ladoAlto === 'dir' ? x : larg - x) * i : r.altura);
  // mezaninos: laje em toda a largura (de face a face, por vão). Lajes apoiadas nos pórticos: a viga de apoio
  // transversal fica no plano do corte, sob a laje, sobre consoles. Apoiadas nas linhas de pilares: as vigas de apoio
  // longitudinais aparecem cortadas sobre os pilares (mais abaixo).
  const mz = r.mezanino || { cotas: [] };
  const linhas = mz.direcao === 'linhas';
  const hL = Math.max(4, (mz.hLaje > 0 ? mz.hLaje : 0.3) * esc1), hVm0 = Math.max(4, (c.hVigaMz > 0 ? c.hVigaMz : 0.4) * esc1);
  for (const cota of mz.cotas) {
    for (let v = 0; v < r.nVaos; v++) {
      const xa = X(v * r.vao) + pw / 2, xb = X((v + 1) * r.vao) - pw / 2;
      partes.push(`<rect x="${xa}" y="${Y(cota)}" width="${xb - xa}" height="${hL}" class="d-laje"/>`);
      if (!linhas) partes.push(`<rect x="${xa}" y="${Y(cota) + hL}" width="${xb - xa}" height="${hVm0}" class="d-viga-mz"/>`);
    }
    if (!linhas) for (let k = 0; k <= r.nVaos; k++) {
      const x = X(k * r.vao), yc = Y(cota) + hL + hVm0;
      if (k > 0) partes.push(`<rect x="${x - pw / 2 - 7}" y="${yc}" width="7" height="7" class="d-cal"/>`);
      if (k < r.nVaos) partes.push(`<rect x="${x + pw / 2}" y="${yc}" width="7" height="7" class="d-cal"/>`);
    }
  }
  // cobertura: viga pré-moldada MACIÇA inclinada (uma água) ou duas vigas
  // maciças até a cumeeira (duas águas), apoiadas nos pilares. Sem treliça.
  const hv = Math.max(7, 0.5 * esc1);
  if (r.umaAgua) {
    for (let v = 0; v < r.nVaos; v++) {
      const xa = v * r.vao + pw / 2 / esc1, xb = (v + 1) * r.vao - pw / 2 / esc1; // face a face dos pilares
      partes.push(`<polygon points="${X(xa)},${Y(hX(xa)) - hv} ${X(xb)},${Y(hX(xb)) - hv} ${X(xb)},${Y(hX(xb))} ${X(xa)},${Y(hX(xa))}" class="d-tes"/>`);
    }
  } else {
    for (let v = 0; v < r.nVaos; v++) {
      const x0 = v * r.vao, x1 = x0 + r.vao, xm = x0 + r.vao / 2;
      const topo = Y(r.altura), pico = Y(r.altura + (r.vao / 2) * i);
      partes.push(`<polygon points="${X(x0)},${topo - hv} ${X(xm)},${pico - hv} ${X(xm)},${pico} ${X(x0)},${topo}" class="d-tes"/>`);
      partes.push(`<polygon points="${X(xm)},${pico - hv} ${X(x1)},${topo - hv} ${X(x1)},${topo} ${X(xm)},${pico}" class="d-tes"/>`);
    }
  }
  // consoles de apoio da viga nos pilares das extremidades
  for (const [k, lado] of [[0, 1], [r.nVaos, -1]]) {
    const x = X(k * r.vao), yApoio = Y(alturas[k]);
    partes.push(`<rect x="${lado > 0 ? x + pw / 2 : x - pw / 2 - 10}" y="${yApoio}" width="10" height="9" class="d-cal"/>`);
  }
  const plt = r.platibanda;
  for (let k = 0; k <= r.nVaos; k++) {
    const x = X(k * r.vao), h = alturas[k];
    if (plt && ((k === 0 && plt.faces.esq) || (k === r.nVaos && plt.faces.dir))) {
      const pwp = pw * 0.8;
      partes.push(`<rect x="${x - pwp / 2}" y="${Y(h + plt.altura)}" width="${pwp}" height="${Y(h) - Y(h + plt.altura)}" class="d-plat"/>`);
      partes.push(`<text x="${k === 0 ? x - 8 : x + 8}" y="${Y(h + plt.altura) - 4}" class="d-txt d-lar" text-anchor="${k === 0 ? 'end' : 'start'}">platibanda +${f2(h + plt.altura)}</text>`);
    }
    partes.push(`<rect x="${x - pw / 2}" y="${Y(h)}" width="${pw}" height="${Y(0) - Y(h)}" class="d-pil"/>`);
    partes.push(`<circle cx="${x}" cy="${Y(h)}" r="4.5" class="d-pino"/>`);
    partes.push(`<rect x="${x - 15}" y="${Y(0) - 4}" width="30" height="20" class="d-cal"/><rect x="${x - 26}" y="${Y(0) + 16}" width="52" height="12" class="d-sap"/>`);
    partes.push(`<text x="${x}" y="${Y(0) + 46}" class="d-txt" text-anchor="middle">P${k + 1}</text>`);
  }
  // linha de pilares intermediários (meio de cada vão), até a viga ou até o mezanino
  if (r.pilInt) for (const q of r.pilInt.alturasXs || r.pilInt.alturas.map((h, v) => ({ v, x: r.vao / 2, h }))) {
    const v = q.v, xm = X(v * r.vao + q.x), hm = q.h;
    partes.push(`<rect x="${xm - pw / 2}" y="${Y(hm)}" width="${pw}" height="${Y(0) - Y(hm)}" class="d-pil" style="fill:#B9D3EA;stroke:#2B7BB9"/>`);
    partes.push(`<rect x="${xm - 15}" y="${Y(0) - 4}" width="30" height="20" class="d-cal"/><rect x="${xm - 26}" y="${Y(0) + 16}" width="52" height="12" class="d-sap"/>`);
    partes.push(`<text x="${xm}" y="${Y(0) + 46}" class="d-txt" text-anchor="middle" fill="#2B7BB9">PI</text>`);
  }
  // vigas longitudinais cortadas, desenhadas sobre o pilar (atrás dele): baldrame em todos os eixos; fechamento e
  // borda do mezanino só nos pilares das fachadas
  const hV = (c.hViga > 0 ? c.hViga : 0.4) * esc1, hVm = hVm0, bV = pw; // morre na face do pilar
  const secao = (x, yTopo, h, cls) => `<rect x="${x - bV / 2}" y="${yTopo}" width="${bV}" height="${h}" class="${cls}"/>`;
  const fechs = r.cotasFechamento || [];
  const fechFaces = r.fechamento || fechs.map((cota) => ({ cota, faces: { esq: true, dir: true } }));
  const faces = mz.faces || { esq: 'borda', dir: 'borda' };
  for (let k = 0; k <= r.nVaos; k++) {
    const x = X(k * r.vao), face = k === 0 ? 'esq' : k === r.nVaos ? 'dir' : null;
    partes.push(secao(x, Y(0) - hV, hV, 'd-sec-bald'));
    if (linhas) for (const cota of mz.cotas) partes.push(secao(x, Y(cota) + hL, hVm, 'd-sec-apoio'));
    if (!face) continue;
    for (const l of fechFaces) if (l.faces[face]) partes.push(secao(x, Y(l.cota) - hV / 2, hV, 'd-sec-fech'));
    if (!linhas && faces[face] === 'borda') for (const cota of mz.cotas) partes.push(secao(x, Y(cota), hVm, 'd-sec-borda'));
  }
  partes.push(`<line x1="${X(0) - 40}" y1="${Y(0)}" x2="${X(larg) + 40}" y2="${Y(0)}" class="d-terreno"/>`);
  // níveis (à direita)
  const niveis = [[0, 'Topo do cálice'], ...mz.cotas.map((ct, k) => [ct, `Mezanino ${k + 1}`]), ...fechs.map((ct, k) => [ct, `Fechamento ${k + 1}`]), [r.altura, r.umaAgua ? 'Apoio (lado baixo)' : 'Apoio da viga']];
  if (r.umaAgua) niveis.push([Math.max(...alturas), 'Apoio (lado alto)']);
  marcarNiveis(partes, X, Y, X(0) - 24, X(larg) + 26, niveis);
  if (r.umaAgua) partes.push(`<text x="${X(larg / 2)}" y="${Y(hX(larg / 2)) - hv - 8}" class="d-txt" text-anchor="middle">${f2(r.inclinacao)} %</text>`);
  else partes.push(`<text x="${X(larg / 4)}" y="${Y(r.altura + (larg / 4) * i) - hv - 8}" class="d-txt" text-anchor="middle">${f2(r.inclinacao)} %</text>`);
  // vento
  const v = c.vento || {};
  const hE = alturas[0], hD = alturas[alturas.length - 1];
  // setas por fora da parede, no sentido da força (+ = para a direita): pressão empurra a parede, sucção puxa
  const setasW = (x, lado, w, n, h) => Array.from({ length: n }, (_, k) => {
    const y = Y(h * (0.15 + (0.75 * k) / Math.max(1, n - 1)));
    const xa = x + lado * 46, xb = x + lado * 8; // xa = longe da parede, xb = junto
    const [x1, x2] = (w > 0) === (lado < 0) ? [xa, xb] : [xb, xa];
    return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" class="d-vento" marker-end="url(#d-ar)"/>`;
  }).join('');
  if (Number(v.wBarl)) partes.push(setasW(X(0), -1, Number(v.wBarl), 4, hE), `<text x="${X(0) - 50}" y="${Y(hE * 0.15) + 4}" class="d-txt d-lar" text-anchor="end">${f2(v.wBarl)} kN/m</text>`);
  if (Number(v.wSot)) partes.push(setasW(X(larg), 1, Number(v.wSot), 3, hD), `<text x="${X(larg) + 50}" y="${Y(hD * 0.15) + 18}" class="d-txt d-lar">${f2(v.wSot)} kN/m</text>`);
  // vento no telhado: forças verticais nos topos (+ para baixo; sucção = para cima)
  if (Array.isArray(v.P)) v.P.forEach((Pk, k) => {
    if (!Number(Pk)) return;
    const x = X(k * r.vao), yT = Y(alturas[k]) - 12, up = Pk < 0;
    partes.push(up ? `<line x1="${x + 14}" y1="${yT}" x2="${x + 14}" y2="${yT - 34}" class="d-vento" marker-end="url(#d-ar)"/>` : `<line x1="${x + 14}" y1="${yT - 34}" x2="${x + 14}" y2="${yT}" class="d-vento" marker-end="url(#d-ar)"/>`);
    partes.push(`<text x="${x + 18}" y="${yT - 38}" class="d-txt d-lar">${f2(Math.abs(Pk))} kN ${up ? '↑' : '↓'}</text>`);
  });
  if (c.secPilar) {
    // posição do pilar: seção desenhada sob cada P (h no plano do pórtico, b fora do plano)
    const { hPl, bPl } = c.secPilar, ks = 0.5;
    for (let k = 0; k <= r.nVaos; k++) {
      const x = X(k * r.vao), y0 = Y(0) + 54;
      partes.push(`<rect x="${x - (hPl * ks) / 2}" y="${y0}" width="${hPl * ks}" height="${bPl * ks}" class="d-pil"/><text x="${x}" y="${y0 + bPl * ks + 11}" class="d-txt" text-anchor="middle" font-size="9">${f2(hPl).replace(',00', '')} no plano</text>`);
    }
  }
  if (Number(v.Ftopo)) partes.push(`<line x1="${X(0) - 50}" y1="${Y(hE) - 14}" x2="${X(0) - 8}" y2="${Y(hE) - 14}" class="d-vento" marker-end="url(#d-ar)"/><text x="${X(0) - 8}" y="${Y(hE) - 22}" class="d-txt d-lar" text-anchor="end">F ${f2(v.Ftopo)} kN</text>`);
  partes.push(`<line x1="${X(0)}" y1="${Hs - 10}" x2="${X(larg)}" y2="${Hs - 10}" class="d-cota"/><text x="${X(larg / 2)}" y="${Hs - 14}" class="d-txt" text-anchor="middle">${r.nVaos} × ${f2(r.vao)} m</text>`);
  if (c.secPilar) partes.push(`<text x="${X(0) - 22}" y="${Y(0) + 64}" class="d-txt" text-anchor="end" font-size="9">seção (cm)</text>`);
  return `<svg viewBox="0 0 ${W} ${Hs}" role="img" aria-label="Corte do pórtico tipo com ${r.nVaos} vão(s)${r.umaAgua ? ', uma água' : ''}${mz.cotas.length ? `, ${mz.cotas.length} mezanino(s)` : ''}"><defs>${HACHURAS}<marker id="d-ar" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="d-ponta"/></marker></defs>${partes.join('')}</svg>`;
}

const HACHURAS = ['fech', 'borda', 'bald'].map((k) => `<pattern id="h-${k}" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" class="h-${k}"/></pattern>`).join('');

/** Marcadores de nível à direita; rótulos de níveis próximos sobem para não se sobreporem. */
function marcarNiveis(partes, X, Y, x0, xr, niveis) {
  let yTxtAnt = Infinity;
  for (const [ct, nome] of [...niveis].sort((a, b) => a[0] - b[0])) {
    const y = Y(ct), yt = Math.min(y, yTxtAnt - 30);
    yTxtAnt = yt;
    partes.push(`<line x1="${x0}" y1="${y}" x2="${xr + 12}" y2="${y}" class="d-nivel"/>`);
    partes.push(`<circle cx="${xr + 22}" cy="${y}" r="7" fill="#fff" stroke="#14202B"/><path d="M${xr + 22},${y - 7} A7,7 0 0,1 ${xr + 29},${y} L${xr + 22},${y} Z" fill="#14202B"/><path d="M${xr + 22},${y + 7} A7,7 0 0,1 ${xr + 15},${y} L${xr + 22},${y} Z" fill="#14202B"/>`);
    if (yt !== y) partes.push(`<line x1="${xr + 29}" y1="${y}" x2="${xr + 34}" y2="${yt + 4}" class="d-cota"/>`);
    partes.push(`<text x="${xr + 34}" y="${yt - 2}" class="d-txt">${esc(nome)}</text><text x="${xr + 34}" y="${yt + 12}" class="d-txt d-lar">+${f2(ct)} m</text>`);
  }
}

/** Abscissa do eixo k (m): eixos com vãos diferentes (20/11/2026) ou módulos iguais. */
const xEixo = (r, k) => (r.eixosX && r.eixosX[k] != null ? r.eixosX[k] : k * r.espReal);
/** Vão k (m), entre os eixos k e k + 1. */
const vaoK = (r, k) => (r.espacos && r.espacos[k] != null ? r.espacos[k] : r.espReal);
const textoVaos = (r) => (r.espIguais === false ? `vãos de ${[...new Set(r.espacos.map((x) => f2(x)))].join(', ')} m` : `${r.nModulos} módulos de ${f2(r.espReal)} m`);

/** Planta de locação: pórticos, pilares dos eixos, pilares intermediários dos oitões e cotas eixo a eixo. */
export function svgPlanta(r) {
  const W = 680, mx = 50, my = 30;
  const larg = r.nVaos * r.vao, comp = r.comprimento;
  const e = Math.min((W - 2 * mx) / comp, 220 / Math.max(larg, 1));
  const Hs = larg * e + 2 * my + 64;
  const X = (x) => mx + x * e, Y = (y) => my + y * e;
  const p = [];
  for (let k = 0; k < r.nPorticos; k++) {
    const x = X(xEixo(r, k));
    p.push(`<line x1="${x}" y1="${Y(0)}" x2="${x}" y2="${Y(larg)}" class="d-eixo"/>`);
    for (let i = 0; i <= r.nVaos; i++) p.push(`<rect x="${x - 4}" y="${Y(i * r.vao) - 4}" width="8" height="8" class="d-pil"/>`);
  }
  for (let i = 0; i <= r.nVaos; i++) p.push(`<line x1="${X(0)}" y1="${Y(i * r.vao)}" x2="${X(comp)}" y2="${Y(i * r.vao)}" class="d-eixo"/>`);
  if (r.pilInt) for (let k = 0; k < r.nPorticos; k++) for (let v = 0; v < r.nVaos; v++) for (const xi of (r.pilInt.xs || [r.vao / 2])) {
    const oit = k === 0 || k === r.nPorticos - 1;
    if (oit && !(r.pilInt.xsNoOitao || (r.pilOitao % 2 === 1 ? [] : [r.vao / 2])).some((x) => Math.abs(x - xi) < 1e-6)) continue;
    p.push(`<rect x="${X(xEixo(r, k)) - 4}" y="${Y(v * r.vao + xi) - 4}" width="8" height="8" class="d-pil" style="fill:#2B7BB9"/>`);
  }
  for (const x of [X(0), X(comp)]) {
    for (let v = 0; v < r.nVaos; v++) for (let j = 1; j <= r.pilOitao; j++) {
      const y = Y(v * r.vao + (j * r.vao) / (r.pilOitao + 1));
      p.push(`<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" class="d-pil d-oit"/>`);
    }
  }
  // cotas eixo a eixo (20/11/2026, tarde): uma linha com cada vão e outra com o total; números dos eixos em cima, letras à esquerda
  const yC1 = Y(larg) + 22, yC2 = Y(larg) + 44;
  const tick = (x, y) => `<line x1="${x - 4}" y1="${y + 4}" x2="${x + 4}" y2="${y - 4}" stroke="#14202B" stroke-width="1.2"/><line x1="${x}" y1="${Y(larg) + 6}" x2="${x}" y2="${y + 4}" stroke="#9AA39D" stroke-width=".6"/>`;
  p.push(`<line x1="${X(0)}" y1="${yC1}" x2="${X(comp)}" y2="${yC1}" class="d-cota"/>`);
  const poucos = r.nPorticos <= 16;
  for (let k = 0; k < r.nPorticos; k++) {
    const x = X(xEixo(r, k));
    p.push(tick(x, yC1));
    if (poucos || k % 2 === 0 || k === r.nPorticos - 1) p.push(`<text x="${x}" y="${Y(0) - 8}" class="d-txt" text-anchor="middle" font-size="10">${k + 1}</text>`);
    if (k < r.nModulos) { const xm = X(xEixo(r, k) + vaoK(r, k) / 2), wk = vaoK(r, k) * e; if (wk > 26) p.push(`<text x="${xm}" y="${yC1 - 4}" class="d-txt" text-anchor="middle" font-size="${wk > 40 ? 10 : 8}">${f2(vaoK(r, k))}</text>`); }
  }
  p.push(`<line x1="${X(0)}" y1="${yC2}" x2="${X(comp)}" y2="${yC2}" class="d-cota"/>${tick(X(0), yC2)}${tick(X(comp), yC2)}<text x="${X(comp / 2)}" y="${yC2 - 4}" class="d-txt" text-anchor="middle" font-size="10">${f2(comp)} m</text>`);
  for (let j = 0; j <= r.nVaos; j++) p.push(`<text x="${X(0) - 12}" y="${Y(j * r.vao) + 4}" class="d-txt" text-anchor="end" font-size="10">${String.fromCharCode(65 + j)}</text>`);
  // cota transversal (vão), à direita
  const xT = X(comp) + 16;
  p.push(`<line x1="${xT}" y1="${Y(0)}" x2="${xT}" y2="${Y(larg)}" class="d-cota"/>`);
  for (let j = 0; j <= r.nVaos; j++) p.push(`<line x1="${xT - 4}" y1="${Y(j * r.vao) + 4}" x2="${xT + 4}" y2="${Y(j * r.vao) - 4}" stroke="#14202B" stroke-width="1.2"/>`);
  for (let j = 0; j < r.nVaos; j++) p.push(`<text x="${xT + 6}" y="${Y(j * r.vao + r.vao / 2) + 4}" class="d-txt" font-size="10">${f2(r.vao)}</text>`);
  p.push(`<text x="${X(comp / 2)}" y="${Hs - 4}" class="d-txt" text-anchor="middle">${textoVaos(r)} = ${f2(comp)} m · ${r.nPorticos} pórticos · cotas eixo a eixo (m)</text>`);
  return `<svg viewBox="0 0 ${W + 30} ${Hs}" role="img" aria-label="Planta de locação dos pilares com cotas eixo a eixo">${p.join('')}</svg>`;
}


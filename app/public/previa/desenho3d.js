// Reaproveitado da ferramenta de galpões do camposeng-tools
// (TheophanesCampos/camposeng-tools, galpoes/desenho3d.js), sem o app.js:
// cenaGalpao(resumo) monta as peças e svg3d(pecas) desenha o SVG 3D.
// O adaptador da ficha fica em previa.js, nesta mesma pasta.
// Modelo 3D ilustrativo do galpão em SVG, sem biblioteca (decisão do dono, 19/11/2026). Só desenha o que a Geometria
// está considerando; não calcula nada. Peças simplificadas (sem cadeirinha, console e mísulas).
//
// Cada peça é um prisma: um polígono na seção, estendido ao longo de um eixo.
//   { eixo: 'y', sec: [[x, z], ...], de: y0, ate: y1, cls }   peça ao longo do comprimento
//   { eixo: 'x', sec: [[y, z], ...], de: x0, ate: x1, cls }   peça ao longo da largura
// Coordenadas em metros: x na largura (x = 0 no eixo P1), y no comprimento (y = 0 no oitão da frente), z para cima
// (z = 0 no topo do cálice). As faces são desenhadas da mais distante para a mais próxima (algoritmo do pintor).

export const CORES_3D = {
  pilar: [138, 148, 156], cobertura: [196, 202, 206], terca: [160, 170, 177], calha: [110, 122, 132], beiral: [222, 140, 104],
  laje: [226, 230, 226], apoio: [240, 78, 10], borda: [85, 98, 110], fech: [247, 162, 122],
  baldrame: [40, 52, 62], fund: [184, 176, 160],
};

/** Vistas prontas: [azimute, elevação] em graus. */
export const VISTAS_3D = { iso: [-58, 24], frente: [0, 0], lado: [-90, 0], topo: [0, 89] };

const ponto = (p, u, z, t) => (p.eixo === 'y' ? [u, t, z] : [t, u, z]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const escSvg = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Faces 3D de um prisma, com a normal para fora. */
export function facesPrisma(p, passo = 2) {
  const s = p.sec, n = s.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = s[i], b = s[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const ordem = area > 0 ? s : [...s].reverse(); // anti-horário no plano (u, z)
  const t0 = Math.min(p.de, p.ate), t1 = Math.max(p.de, p.ate);
  const A = ordem.map(([u, z]) => ponto(p, u, z, t0)), B = ordem.map(([u, z]) => ponto(p, u, z, t1));
  const lista = [A.slice().reverse(), B];
  // faces laterais longas em pedaços (até `passo` m), para o algoritmo do pintor ordenar melhor peças compridas
  const k = p.cls === 'laje' ? 1 : Math.max(1, Math.ceil((t1 - t0) / passo - 1e-9));
  const corte = (q, f) => ordem.map(([u, z]) => ponto(p, u, z, t0 + ((t1 - t0) * f) / k))[q];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let m = 0; m < k; m++) lista.push([corte(i, m), corte(j, m), corte(j, m + 1), corte(i, m + 1)]);
  }
  // a troca de coordenadas do eixo y é uma permutação ímpar: inverte o sentido do produto vetorial
  const sinal = p.eixo === 'y' ? -1 : 1;
  return lista.map((pts) => {
    let nv = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    if (Math.hypot(...nv) < 1e-12 && pts[3]) nv = cross(sub(pts[2], pts[1]), sub(pts[3], pts[1]));
    nv = nv.map((x) => x * sinal);
    return { pts, n: unit(nv), cls: p.cls };
  });
}

/** SVG da cena. az e el em graus. */
/**
 * SVG da cena. az e el em graus. `setas` (opcional, por cima das peças): [{ de: [x,y,z], ate: [x,y,z], cor, txt }]
 * (vento: setas de pressão e sucção com o coeficiente); `textos`: [{ em: [x,y,z], txt, cor }].
 */
export function svg3d(pecas, { az = -58, el = 24, W = 900, H = 480, setas = [], textos = [] } = {}) {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  const r = [Math.cos(a), Math.sin(a), 0];
  const u = [-Math.sin(e) * Math.sin(a), Math.sin(e) * Math.cos(a), Math.cos(e)];
  const v = cross(r, u); // aponta para a câmera
  const luz = unit([0.35, -0.55, 0.85]);
  const todas = [];
  for (const p of pecas) for (const f of facesPrisma(p)) {
    if (dot(f.n, v) <= 1e-6) continue; // face de costas
    const c = f.pts.reduce((m, q) => [m[0] + q[0], m[1] + q[1], m[2] + q[2]], [0, 0, 0]).map((x) => x / f.pts.length);
    todas.push({ ...f, prof: dot(c, v) });
  }
  todas.sort((f, g) => f.prof - g.prof);
  const proj = (q) => [dot(q, r), -dot(q, u)];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const f of todas) for (const q of f.pts) { const [x, y] = proj(q); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (const q of [...setas.flatMap((sA) => [sA.de, sA.ate]), ...textos.map((t) => t.em)]) { const [x, y] = proj(q); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (!todas.length) return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Vista 3D do galpão"></svg>`;
  const m = textos.length ? 70 : 16, esc = Math.min((W - 2 * m) / Math.max(x1 - x0, 1e-6), (H - 2 * m) / Math.max(y1 - y0, 1e-6));
  const ox = (W - (x1 - x0) * esc) / 2 - x0 * esc, oy = (H - (y1 - y0) * esc) / 2 - y0 * esc;
  const partes = todas.map((f) => {
    const k = 0.62 + 0.38 * Math.max(0, dot(f.n, luz));
    const [R, G, B] = (CORES_3D[f.cls] || [200, 200, 200]).map((c) => Math.round(Math.min(255, c * k + (1 - k) * 30)));
    const pts = f.pts.map((q) => { const [x, y] = proj(q); return `${(ox + x * esc).toFixed(1)},${(oy + y * esc).toFixed(1)}`; }).join(' ');
    return `<polygon points="${pts}" fill="rgb(${R},${G},${B})" stroke="#14202B" stroke-opacity=".45" stroke-width=".6" stroke-linejoin="round"/>`;
  });
  const P2 = (q) => { const [x, y] = proj(q); return [ox + x * esc, oy + y * esc]; };
  const cores = [...new Set(setas.map((sA) => sA.cor || '#F04E0A'))];
  const idCor = (c) => 'v3d' + cores.indexOf(c);
  for (const sA of setas) {
    const [xa, ya] = P2(sA.de), [xb, yb] = P2(sA.ate), c = sA.cor || '#F04E0A';
    partes.push(`<line x1="${xa.toFixed(1)}" y1="${ya.toFixed(1)}" x2="${xb.toFixed(1)}" y2="${yb.toFixed(1)}" stroke="${escSvg(c)}" stroke-width="2" marker-end="url(#${idCor(c)})"/>`);
  }
  for (const t of textos) {
    const [x, y] = P2(t.em);
    partes.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="${escSvg(t.cor || '#14202B')}" stroke="#fff" stroke-width="3" paint-order="stroke">${escSvg(t.txt)}</text>`);
  }
  const defs = cores.map((c) => `<marker id="${idCor(c)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${escSvg(c)}"/></marker>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Vista 3D do galpão"><defs>${defs}</defs>${partes.join('')}</svg>`;
}

const ret = (u0, u1, z0, z1) => [[u0, z0], [u1, z0], [u1, z1], [u0, z1]];
/** Seção Pi simplificada (proporções da laje 125 × 30) de largura w e altura h, topo em `topo`. */
function secaoPi(u0, w, topo, h) {
  const k = w / 1.25, hf = Math.min(0.05, h / 4), a = 0.07 * k, b = 0.035 * k, e1 = u0 + w / 4, e2 = u0 + (3 * w) / 4;
  return [[u0, topo], [u0 + w, topo], [u0 + w, topo - hf], [e2 + a, topo - hf], [e2 + b, topo - h], [e2 - b, topo - h], [e2 - a, topo - hf],
    [e1 + a, topo - hf], [e1 + b, topo - h], [e1 - b, topo - h], [e1 - a, topo - hf], [u0, topo - hf]];
}

/**
 * Peças do galpão a partir do resumo da Geometria.
 * @param r resumo de calcularGeometria
 * @param d medidas (m): pilar {bx, by}, viga {b, h}, vigaMz {b, h}, laje {b, h}, terca h, cobertura (h da viga maciça nas
 *          pontas ou da viga inclinada), calhas (bool)
 * @param cam camadas visíveis { cobertura, mezanino, vigas, pilares }
 */
export function cenaGalpao(r, d = {}, cam = {}) {
  const P = [];
  const vis = { cobertura: true, mezanino: true, vigas: true, pilares: true, ...cam };
  const add = (c, o) => { if (vis[c]) P.push(o); };
  const nV = r.nVaos, vao = r.vao, L = r.comprimento, esp = r.espReal, nMod = r.nModulos, i = r.inclinacao / 100;
  const larguras = r.largurasNaves?.length ? r.largurasNaves : Array.from({ length: nV }, () => vao);
  const eixosN = r.eixosNaves?.length === larguras.length + 1
    ? r.eixosNaves : larguras.reduce((acc, w) => [...acc, acc[acc.length - 1] + w], [0]);
  const larg = eixosN[eixosN.length - 1];
  const bx = d.pilar?.bx || 0.3, by = d.pilar?.by || 0.3;
  const bv = d.viga?.b || 0.15, hv = d.viga?.h || 0.4, bvm = d.vigaMz?.b || 0.15, hvm = d.vigaMz?.h || 0.4;
  const hLaje = d.laje?.h || 0.3, largLaje = d.laje?.b || 1.25, hTer = d.terca || 0.17, hCob = d.cobertura || 0.5;
  const H = r.altura;
  // vãos entre pórticos (20/11/2026): posição de cada eixo e vão k (iguais ou eixo a eixo)
  const yk = (k) => (r.eixosX && r.eixosX[k] != null ? r.eixosX[k] : k * esp), vk = (k) => (r.espacos && r.espacos[k] != null ? r.espacos[k] : esp);
  /** Altura do apoio da cobertura em x. */
  const naveDe = (x) => Math.min(nV - 1, Math.max(0, eixosN.findIndex((e, k) => k > 0 && x <= e) - 1));
  const hEm = (x) => {
    if (!r.umaAgua) return H;
    const v = naveDe(x), local = x - eixosN[v];
    return H + (r.ladoAlto === 'dir' ? local : larguras[v] - local) * i;
  };
  /** Topo da cobertura em x (sobre o qual ficam as terças). */
  const topoEm = (x) => {
    if (r.umaAgua) return hEm(x) + hCob;
    const v = naveDe(x), xv = x - eixosN[v];
    return H + hCob + Math.min(xv, larguras[v] - xv) * i;
  };
  // pilares dos pórticos e dos oitões, com fundação
  const pilar = (x, y, h) => {
    add('pilares', { eixo: 'y', sec: ret(x - bx / 2, x + bx / 2, 0, h), de: y - by / 2, ate: y + by / 2, cls: 'pilar' });
    add('pilares', { eixo: 'y', sec: ret(x - 0.45, x + 0.45, -0.7, 0), de: y - 0.45, ate: y + 0.45, cls: 'fund' });
  };
  const pl = r.platibanda;
  // Platibanda só nas laterais externas; divisa do geminado não tem.
  const hPl = (j) => (!pl ? 0 : (j === 0 && pl.faces.esq) || (j === nV && pl.faces.dir) ? pl.altura : 0);
  for (let k = 0; k <= nMod; k++) for (let j = 0; j <= nV; j++) pilar(eixosN[j], yk(k), (r.alturasEixos ? r.alturasEixos[j] : H) + hPl(j));
  for (const y of [0, L]) for (let v = 0; v < nV; v++) for (let j = 1; j <= r.pilOitao; j++) { const x = eixosN[v] + (j * larguras[v]) / (r.pilOitao + 1); pilar(x, y, hEm(x)); }
  // Tocos do baldrame frente/fundo: peça curta só de apoio.
  if (r.baldrame?.marcado && ['perimetro', 'frente_fundo'].includes(r.baldrame.onde || 'perimetro')) {
    for (const toco of r.baldrame.tocos || []) pilar(toco.x, toco.lado === 'frente' ? 0 : L, 0.1);
  }
  if (r.pilInt) for (let k = 0; k <= nMod; k++) for (const q of r.pilInt.alturasXs || r.pilInt.alturas.map((h, v) => ({ v, x: larguras[v] / 2, h }))) {
    if ((k === 0 || k === nMod) && !(r.pilInt.xsNoOitao || (r.pilOitao % 2 === 1 ? [] : [larguras[0] / 2])).some((x) => Math.abs(x - q.x) < 1e-6)) continue;
    pilar(eixosN[q.v] + q.x, yk(k), q.h);
  }
  // cobertura: viga pré-moldada maciça inclinada por vão e pórtico (nunca treliça)
  for (let k = 0; k <= nMod; k++) {
    const y = yk(k);
    for (let v = 0; v < nV; v++) {
      const x0 = eixosN[v], x1 = eixosN[v + 1], xm = x0 + larguras[v] / 2;
      const sec = r.umaAgua
        ? [[x0, hEm(x0 + 0.001)], [x1, hEm(x1 - 0.001)], [x1, hEm(x1 - 0.001) + hCob], [x0, hEm(x0 + 0.001) + hCob]]
        : [[x0, H], [x1, H], [x1, H + hCob], [xm, H + hCob + (larguras[v] / 2) * i], [x0, H + hCob]];
      add('cobertura', { eixo: 'y', sec, de: y - 0.075, ate: y + 0.075, cls: 'cobertura' });
    }
  }
  // beirais (20/11/2026, tarde; só no 3D): faixa de telha além do pilar, seguindo a inclinação, nas duas bordas
  const bei = r.beiral > 0 ? r.beiral : 0;
  if (bei) {
    for (const [x0, sx] of [[0, -1], [larg, 1]]) {
      const zt = topoEm(x0) + hTer, cai = r.umaAgua ? (r.ladoAlto === 'dir' ? -sx : sx) * bei * i : bei * i; // desce para fora (uma água: sobe no lado alto)
      const xa = x0, xb = x0 + sx * bei, za = zt, zb = zt - cai;
      add('cobertura', { eixo: 'y', sec: [[xa, za], [xb, zb], [xb, zb + 0.06], [xa, za + 0.06]], de: -0.1, ate: L + 0.1, cls: 'beiral' });
    }
  }
  // terças (por módulo)
  const nT = Math.max(2, r.tercasAgua || 2), xsT = [];
  if (r.umaAgua) for (let v = 0; v < nV; v++) for (let t = 0; t < nT; t++) xsT.push(eixosN[v] + 0.15 + ((larguras[v] - 0.3) * t) / (nT - 1));
  else for (let v = 0; v < nV; v++) for (let t = 0; t < nT; t++) { const s = 0.15 + ((larguras[v] / 2 - 0.25) * t) / (nT - 1); xsT.push(eixosN[v] + s, eixosN[v + 1] - s); }
  for (const x of xsT) for (let k = 0; k < nMod; k++) add('cobertura', { eixo: 'y', sec: ret(x - 0.055, x + 0.055, topoEm(x), topoEm(x) + hTer), de: yk(k) + 0.08, ate: yk(k + 1) - 0.08, cls: 'terca' });
  // calhas (booleano por compatibilidade ou objeto por lado { frente, fundo, esquerda, direita })
  if (d.calhas) {
    const cObj = typeof d.calhas === 'object' ? d.calhas : null;
    const temEsq = cObj ? !!cObj.esquerda : (!r.umaAgua || r.ladoAlto === 'dir');
    const temDir = cObj ? !!cObj.direita : (!r.umaAgua || r.ladoAlto !== 'dir');
    const xsC = [];
    if (temEsq) xsC.push(-0.25);
    if (temDir) xsC.push(larg + 0.25);
    if (temEsq || temDir || !cObj) xsC.push(...eixosN.slice(1, -1).flatMap((x) => [x - 0.25, x + 0.25]));
    for (const xc of xsC) {
      const z = hEm(Math.min(larg, Math.max(0, xc))) + 0.05;
      for (let k = 0; k < nMod; k++) add('cobertura', { eixo: 'y', sec: [[xc - 0.22, z], [xc + 0.22, z], [xc + 0.22, z + 0.45], [xc + 0.16, z + 0.45], [xc + 0.16, z + 0.07], [xc - 0.16, z + 0.07], [xc - 0.16, z + 0.45], [xc - 0.22, z + 0.45]], de: yk(k), ate: yk(k + 1), cls: 'calha' });
    }
    if (cObj) {
      const ysC = [];
      if (cObj.frente) ysC.push(-0.25);
      if (cObj.fundo) ysC.push(L + 0.25);
      for (const yc of ysC) {
        const z = H + 0.05;
        for (let v = 0; v < nV; v++) add('cobertura', { eixo: 'x', sec: [[yc - 0.22, z], [yc + 0.22, z], [yc + 0.22, z + 0.45], [yc + 0.16, z + 0.45], [yc + 0.16, z + 0.07], [yc - 0.16, z + 0.07], [yc - 0.16, z + 0.45], [yc - 0.22, z + 0.45]], de: eixosN[v], ate: eixosN[v + 1], cls: 'calha' });
      }
    }
  }
  // vigas longitudinais (por módulo, de face a face dos pilares) e transversais (por vão)
  const vigaLong = (x, zt, h, b, cls) => { for (let k = 0; k < nMod; k++) add('vigas', { eixo: 'y', sec: ret(x - b / 2, x + b / 2, zt - h, zt), de: yk(k) + by / 2, ate: yk(k + 1) - by / 2, cls }); };
  const vigaTrans = (y, zt, h, b, cls) => { for (let v = 0; v < nV; v++) add('vigas', { eixo: 'x', sec: ret(y - b / 2, y + b / 2, zt - h, zt), de: eixosN[v] + bx / 2, ate: eixosN[v + 1] - bx / 2, cls }); };
  if (r.baldrame && r.baldrame.marcado) {
    const ondeB = r.baldrame.onde || 'perimetro';
    if (ondeB === 'perimetro' || ondeB === 'laterais') {
      for (const x of [0, larg]) vigaLong(x, hv, hv, bv, 'baldrame');
    }
    if (ondeB === 'perimetro' || ondeB === 'frente_fundo') {
      for (const y of [0, L]) vigaTrans(y, hv, hv, bv, 'baldrame');
    }
  }
  const faceX = { esq: 0, dir: larg }, faceY = { frente: 0, fundo: L };
  for (const l of r.fechamento || []) {
    const zt = l.cota + hv / 2;
    for (const f of ['esq', 'dir']) if (l.faces[f]) vigaLong(faceX[f], zt, hv, bv, 'fech');
    for (const f of ['frente', 'fundo']) if (l.faces[f]) vigaTrans(faceY[f], zt, hv, bv, 'fech');
  }
  // mezanino
  const M = r.mezanino || {};
  const faces = M.faces || {};
  const linhas = M.direcao === 'linhas';
  const nLajes = (M.pavimentos || 0) * nV * nMod * Math.ceil((linhas ? Math.max(...Array.from({ length: nMod }, (_, k) => vk(k))) : vao) / largLaje);
  const simples = nLajes > 300; // muitas lajes: uma placa por vão e módulo, para não pesar
  for (const c of M.cotas || []) {
    const zApoio = c - hLaje;
    if (!linhas) {
      for (let k = 0; k <= nMod; k++) vigaTrans(yk(k), zApoio, hvm, bvm, 'apoio');
      for (const f of ['esq', 'dir']) if (faces[f] === 'borda') vigaLong(faceX[f], c, hvm, bvm, 'borda');
      for (let v = 0; v < nV; v++) {
        const n = Math.max(1, Math.ceil(larguras[v] / largLaje - 1e-9)), w = (larguras[v] - bx) / n;
        for (let k = 0; k < nMod; k++) {
          if (simples) { add('mezanino', { eixo: 'y', sec: ret(eixosN[v] + bx / 2, eixosN[v + 1] - bx / 2, c - hLaje, c), de: yk(k) + bvm / 2, ate: yk(k + 1) - bvm / 2, cls: 'laje' }); continue; }
          for (let q = 0; q < n; q++) add('mezanino', { eixo: 'y', sec: secaoPi(eixosN[v] + bx / 2 + q * w, w, c, hLaje), de: yk(k) + bvm / 2, ate: yk(k + 1) - bvm / 2, cls: 'laje' });
        }
      }
    } else {
      for (let j = 0; j <= nV; j++) vigaLong(eixosN[j], zApoio, hvm, bvm, 'apoio');
      for (const f of ['frente', 'fundo']) if (faces[f] === 'borda') vigaTrans(faceY[f], c, hvm, bvm, 'borda');
      for (let v = 0; v < nV; v++) for (let k = 0; k < nMod; k++) {
        if (simples) { add('mezanino', { eixo: 'x', sec: ret(yk(k) + by / 2, yk(k + 1) - by / 2, c - hLaje, c), de: eixosN[v] + bvm / 2, ate: eixosN[v + 1] - bvm / 2, cls: 'laje' }); continue; }
        const n = Math.max(1, Math.ceil(vk(k) / largLaje - 1e-9)), w = (vk(k) - by) / n;
        for (let q = 0; q < n; q++) add('mezanino', { eixo: 'x', sec: secaoPi(yk(k) + by / 2 + q * w, w, c, hLaje), de: eixosN[v] + bvm / 2, ate: eixosN[v + 1] - bvm / 2, cls: 'laje' });
      }
    }
  }
  return P;
}

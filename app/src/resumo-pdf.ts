// Resumo da solicitação em PDF (sem serviço pago, sem dependência):
// PDF válido com os dados da ficha e o esquema do galpão em planta e corte,
// na mesma linguagem visual da prévia do site (planSVG + prévia geométrica):
// frente embaixo com a rua, rótulos FUNDO/FRENTE/ESQUERDA/DIREITA, divisa
// vermelha, portão cinza, beiral tracejado, calha azul, mezanino âmbar,
// medidas dentro do desenho e legenda.

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : (v as number);
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const txt = (v: unknown): string => (v == null || v === '' ? '—' : String(v));
const m = (v: unknown): string => {
  const n = num(v);
  return n == null ? '—' : `${String(n).replace('.', ',')} m`;
};
const simNao = (v: unknown): string => (v === true ? 'Sim' : v === false ? 'Não' : '—');

// PDF usa WinAnsi (Latin-1): acentos do português entram direto; só troca
// travessões/aspas tipográficas e o que estiver fora do Latin-1.
const winAnsi = (s: string): string =>
  s
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/✓/g, 'ok')
    .replace(/[^\x00-\xFF]/g, '?');
const escPdf = (s: string): string =>
  winAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const LADOS = ['frente', 'fundo', 'esquerda', 'direita'] as const;
type Lado = (typeof LADOS)[number];
const LN: Record<Lado, string> = { frente: 'Frente', fundo: 'Fundo', esquerda: 'Esquerda', direita: 'Direita' };

// Paleta do site: grafite #23272E, vermelho #B8121B, fundo #FAFBFA.
const GRAFITE: [number, number, number] = [0.137, 0.153, 0.18];
const VERMELHO: [number, number, number] = [0.722, 0.071, 0.106];
const CINZA: [number, number, number] = [0.42, 0.46, 0.5];
const AZUL_CALHA: [number, number, number] = [0.13, 0.39, 0.72];
const AMBAR: [number, number, number] = [0.96, 0.78, 0.35];
const LARANJA: [number, number, number] = [0.94, 0.31, 0.04];

export function gerarResumoPdf(ficha: { codigo: string | null; dados: Obj }): Uint8Array {
  const d = ficha.dados;
  const cliente = obj(d.cliente);
  const obra = obj(d.obra);
  const galpao = obj(d.galpao);
  const telhado = obj(galpao.telhado);
  const adicionais = obj(d.adicionais);
  const mezanino = obj(d.mezanino);
  const lados = obj(d.lados);
  const ns = obj(d.ns);
  const ladoDe = (l: Lado): Obj => obj(lados[l]);

  const largura = num(galpao.largura) ?? 10;
  const comprimento = num(galpao.comprimento) ?? 35;
  const peDireito = num(galpao.peDireito) ?? 6;
  const aguas = num(telhado.aguas) === 1 ? 1 : 2;
  const inclinacao = num(telhado.inclinacaoPct) ?? 20;
  const temMezanino = adicionais.mezanino === true || (mezanino.tipo != null && mezanino.tipo !== 'nao');

  // Lado a lado pendente: pulado ou com resposta faltando (sem "não sei").
  const ladosPendentes = LADOS.filter((l) =>
    ['divisa', 'alvenaria', 'platibanda', 'calha'].some(
      (f) => ladoDe(l)[f] == null && ns[`lados.${l}.${f}`] !== true,
    ),
  );
  const ladoALadoPendente = ladosPendentes.length > 0;

  const marcados = [
    ['piso', 'Piso'],
    ['baldrame', 'Vigas baldrames'],
    ['marquise', 'Marquise'],
    ['anexo', 'Anexo'],
    ['mezanino', 'Mezanino'],
  ]
    .filter(([k]) => adicionais[k] === true)
    .map(([, nome]) => nome);

  const usoTxt = ({ comercial: 'Comercial', academia: 'Academia', deposito: 'Depósito', secador: 'Secador' } as Obj)[
    String(galpao.uso)
  ] as string | undefined;

  const linhas: Array<[string, string]> = [
    ['Cliente', txt(cliente.nome)],
    ['Telefone', txt(cliente.telefone)],
    ['E-mail', txt(cliente.email)],
    ['Cidade', txt(obra.cidade)],
    [
      'Terreno',
      num(obra.terrenoLargura) && num(obra.terrenoComprimento)
        ? `${m(obra.terrenoLargura)} x ${m(obra.terrenoComprimento)} (${Math.round((num(obra.terrenoLargura) as number) * (num(obra.terrenoComprimento) as number))} m²)`
        : txt(obra.tamanhoTerreno),
    ],
    ['Localização', txt(obra.endereco ?? obra.localizacao)],
    ['Galpão', `${m(galpao.largura)} x ${m(galpao.comprimento)} · pé-direito ${m(galpao.peDireito)}`],
    ['Uso', usoTxt ?? txt(galpao.usoOutro ?? galpao.uso)],
    ['Pavimentos', galpao.pavimentos === 3 ? '3 ou mais' : txt(galpao.pavimentos)],
    ['Telhado', `${aguas} água(s), inclinação ${inclinacao}%${telhado.telha ? ', telha ' + txt(telhado.telha) : ''}`],
    ['Adicionais', marcados.length ? marcados.join(', ') : 'Nenhum'],
    [
      'Mezanino',
      temMezanino
        ? `${txt(mezanino.tipo)}${mezanino.tipo === 'parcial' ? ` de ${m(mezanino.de)} a ${m(mezanino.ate)} da frente` : ''}`
        : 'Não',
    ],
    ['Captação de água', simNao(d.captacaoAgua)],
    ['Prazo desejado', txt(obra.prazoDesejadoData)],
    ['Lado a lado', ladoALadoPendente ? `Pendente: completar ${ladosPendentes.map((l) => LN[l].toLowerCase()).join(', ')}` : 'Completo'],
    ['Observações', txt(d.observacoes).slice(0, 110)],
  ];

  const ops: string[] = [];
  const f1 = (n: number) => n.toFixed(1);
  const texto = (x: number, y: number, tamanho: number, fonte: 'F1' | 'F2', s: string) =>
    ops.push(`BT /${fonte} ${tamanho} Tf ${f1(x)} ${f1(y)} Td (${escPdf(s)}) Tj ET`);
  // Largura aproximada da Helvetica para centralizar rótulos.
  const largTexto = (s: string, tamanho: number, negrito = false) =>
    s.length * tamanho * (negrito ? 0.58 : 0.52);
  const textoCentro = (cx: number, y: number, tamanho: number, fonte: 'F1' | 'F2', s: string) =>
    texto(cx - largTexto(s, tamanho, fonte === 'F2') / 2, y, tamanho, fonte, s);
  const textoRot = (x: number, y: number, graus: number, tamanho: number, fonte: 'F1' | 'F2', s: string) => {
    const rad = (graus * Math.PI) / 180;
    const c = Math.cos(rad);
    const sn = Math.sin(rad);
    const meio = largTexto(s, tamanho, fonte === 'F2') / 2;
    ops.push(
      `BT /${fonte} ${tamanho} Tf ${f1(c)} ${f1(sn)} ${f1(-sn)} ${f1(c)} ${f1(x - c * meio)} ${f1(y - sn * meio)} Tm (${escPdf(s)}) Tj ET`,
    );
  };
  const linha = (x1: number, y1: number, x2: number, y2: number, larguraLinha = 1, tracejado = false) =>
    ops.push(
      `${tracejado ? '[4 3] 0 d ' : '[] 0 d '}${larguraLinha} w ${f1(x1)} ${f1(y1)} m ${f1(x2)} ${f1(y2)} l S`,
    );
  const retangulo = (x: number, y: number, w: number, h: number, preencher = false, larguraLinha = 1) =>
    ops.push(`[] 0 d ${larguraLinha} w ${f1(x)} ${f1(y)} ${f1(w)} ${f1(h)} re ${preencher ? 'f' : 'S'}`);
  const cor = (rgb: [number, number, number], traco = true) =>
    ops.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} ${traco ? 'RG' : 'rg'}`);
  const painel = (x: number, y: number, w: number, h: number, titulo: string) => {
    cor([0.98, 0.984, 0.98], false);
    retangulo(x, y, w, h, true);
    cor([0.85, 0.88, 0.9]);
    retangulo(x, y, w, h, false, 0.8);
    cor(GRAFITE, false);
    texto(x + 14, y + h - 24, 13, 'F2', titulo);
  };

  // Cabeçalho Renovar
  cor(GRAFITE, false);
  retangulo(0, 782, 595, 60, true);
  cor([1, 1, 1], false);
  texto(42, 812, 20, 'F2', 'RENOVAR');
  texto(42, 794, 11, 'F1', 'Resumo da solicitação de orçamento');
  if (ficha.codigo) texto(553 - largTexto(ficha.codigo, 13, true), 812, 13, 'F2', ficha.codigo);
  cor(VERMELHO, false);
  retangulo(0, 776, 595, 6, true);

  // Dados em duas colunas
  let y = 752;
  const metade = Math.ceil(linhas.length / 2);
  linhas.forEach(([rotulo, valor], i) => {
    const col = i < metade ? 0 : 1;
    const yy = y - (i % metade) * 23;
    const x = col === 0 ? 42 : 308;
    cor(CINZA, false);
    texto(x, yy, 8.5, 'F1', rotulo.toUpperCase());
    cor(rotulo === 'Lado a lado' && ladoALadoPendente ? VERMELHO : GRAFITE, false);
    texto(x, yy - 11, 10.5, 'F2', valor.slice(0, 44));
  });
  const fimDados = y - metade * 23 - 4;

  // ---------- Planta (vista de cima, rua embaixo, como no site) ----------
  const painelY = 192;
  const painelH = fimDados - painelY - 14;
  painel(42, painelY, 252, painelH, 'Planta — esquema do galpão');
  painel(306, painelY, 247, painelH, 'Corte — esquema do galpão');

  const areaPlanta = { x: 42 + 34, y: painelY + 52, w: 252 - 68, h: painelH - 52 - 44 };
  const escalaP = Math.min(areaPlanta.w / largura, areaPlanta.h / comprimento);
  const pw = largura * escalaP;
  const ph = comprimento * escalaP;
  const px = areaPlanta.x + (areaPlanta.w - pw) / 2;
  const py = areaPlanta.y + (areaPlanta.h - ph) / 2;
  const px1 = px + pw;
  const py1 = py + ph;
  const geo: Record<Lado, [number, number, number, number]> = {
    frente: [px, py, px1, py],
    fundo: [px, py1, px1, py1],
    esquerda: [px, py, px, py1],
    direita: [px1, py, px1, py1],
  };

  // Corpo + mezanino + módulos
  cor([1, 1, 1], false);
  retangulo(px, py, pw, ph, true);
  if (temMezanino) {
    cor(AMBAR, false);
    ops.push('q /GS0 gs');
    if (mezanino.tipo === 'total') retangulo(px, py, pw, ph, true);
    else {
      const de = Math.max(0, num(mezanino.de) ?? 0);
      const ate = Math.min(comprimento, num(mezanino.ate) ?? comprimento);
      if (ate > de) retangulo(px, py + de * escalaP, pw, (ate - de) * escalaP, true);
    }
    ops.push('Q');
    cor([0.55, 0.42, 0.1], false);
    textoCentro(px + pw / 2, py + 10, 8.5, 'F2', 'Mezanino');
  }
  const nModulos = Math.max(1, Math.ceil(comprimento / 7));
  cor([0.82, 0.85, 0.87]);
  for (let i = 1; i < nModulos; i++) linha(px, py + (ph / nModulos) * i, px1, py + (ph / nModulos) * i, 0.6);

  // Beiral/marquise tracejados por fora da parede
  for (const l of LADOS) {
    const d = ladoDe(l);
    const avanco = Math.max(num(d.beiral) ?? 0, num(d.marquise) ?? 0);
    if (avanco <= 0) continue;
    const e = Math.min(avanco * escalaP, 16);
    const r: Record<Lado, [number, number, number, number]> = {
      frente: [px, py - e, pw, e],
      fundo: [px, py1, pw, e],
      esquerda: [px - e, py, e, ph],
      direita: [px1, py, e, ph],
    };
    cor(CINZA);
    ops.push('[4 3] 0 d');
    retangulo(r[l][0], r[l][1], r[l][2], r[l][3], false, 1);
    ops.push('[] 0 d');
  }

  // Paredes: divisa vermelha grossa, demais grafite
  for (const l of LADOS) {
    const c = geo[l];
    const divisa = ladoDe(l).divisa === true;
    cor(divisa ? VERMELHO : GRAFITE);
    linha(c[0], c[1], c[2], c[3], divisa ? 3.4 : 2.2);
    // Calha: linha azul por dentro
    if (ladoDe(l).calha === true) {
      const k = 4.5;
      const cc: Record<Lado, [number, number, number, number]> = {
        frente: [c[0], c[1] + k, c[2], c[3] + k],
        fundo: [c[0], c[1] - k, c[2], c[3] - k],
        esquerda: [c[0] + k, c[1], c[2] + k, c[3]],
        direita: [c[0] - k, c[1], c[2] - k, c[3]],
      };
      cor(AZUL_CALHA);
      linha(cc[l][0], cc[l][1], cc[l][2], cc[l][3], 1.2);
    }
    // Portões: trecho cinza grosso sobre a parede
    const portoes = Array.isArray(ladoDe(l).portoes) ? (ladoDe(l).portoes as Obj[]) : [];
    const larguras: number[] = [];
    for (const p of portoes) {
      const qtd = Math.min(8, Math.max(0, Math.round(num(p.qtd) ?? 0)));
      for (let i = 0; i < qtd; i++) larguras.push(num(p.largura) ?? 3);
    }
    const horizontal = l === 'frente' || l === 'fundo';
    const len = horizontal ? pw : ph;
    larguras.forEach((larguraPortao, i) => {
      const pos = ((i + 1) / (larguras.length + 1)) * len;
      const gw = Math.min(larguraPortao * escalaP, (len / (larguras.length + 1)) * 0.9);
      cor([0.62, 0.66, 0.7]);
      if (horizontal) linha(c[0] + pos - gw / 2, c[1], c[0] + pos + gw / 2, c[1], 4.4);
      else linha(c[0], c[1] + pos - gw / 2, c[0], c[1] + pos + gw / 2, 4.4);
    });
  }

  // Rótulos dos lados + medidas dentro, como no desenho do site
  cor(VERMELHO, false);
  textoCentro(px + pw / 2, py1 + 9, 10, 'F2', 'FUNDO');
  textoCentro(px + pw / 2, py - 15, 10, 'F2', 'FRENTE');
  textoRot(px - 13, py + ph / 2, 90, 10, 'F2', 'ESQUERDA');
  textoRot(px1 + 15, py + ph / 2, -90, 10, 'F2', 'DIREITA');
  cor(CINZA, false);
  textoCentro(px + pw / 2, py1 - 14, 9.5, 'F1', m(galpao.largura));
  textoRot(px + 13, py + ph / 2, 90, 9.5, 'F1', m(galpao.comprimento));

  // Rua
  cor([0.9, 0.92, 0.94], false);
  retangulo(42 + 14, painelY + 14, 252 - 28, 24, true);
  cor(CINZA, false);
  textoCentro(42 + 126, painelY + 22, 10, 'F2', 'RUA');

  // ---------- Corte (pórtico, como na prévia) ----------
  const areaCorte = { x: 306 + 30, y: painelY + 64, w: 247 - 60, h: painelH - 64 - 52 };
  const alturaTelhado = peDireito + (largura * (inclinacao / 100)) / (aguas === 1 ? 1 : 2);
  const escalaC = Math.min(areaCorte.w / largura, areaCorte.h / alturaTelhado);
  const cw = largura * escalaC;
  const ch = peDireito * escalaC;
  const subida = (largura * (inclinacao / 100) * escalaC) / (aguas === 1 ? 1 : 2);
  const cx = areaCorte.x + (areaCorte.w - cw) / 2;
  const cy = areaCorte.y + Math.max(0, (areaCorte.h - alturaTelhado * escalaC) / 2);
  const cx1 = cx + cw;
  const topoEsq = cy + ch + (aguas === 1 ? 0 : 0);
  const topoDir = cy + ch + (aguas === 1 ? subida : 0);
  const cumeeira = cy + ch + subida;

  // Chão
  cor(GRAFITE);
  linha(cx - 16, cy, cx1 + 16, cy, 1.6);
  cor([0.82, 0.85, 0.87]);
  for (let hx = cx - 14; hx < cx1 + 14; hx += 12) linha(hx, cy, hx - 5, cy - 6, 0.7);

  // Pilares
  cor([0.86, 0.88, 0.87], false);
  retangulo(cx - 3, cy, 6, ch, true);
  retangulo(cx1 - 3, cy, 6, aguas === 1 ? ch + subida : ch, true);
  cor(GRAFITE);
  retangulo(cx - 3, cy, 6, ch, false, 1.1);
  retangulo(cx1 - 3, cy, 6, aguas === 1 ? ch + subida : ch, false, 1.1);

  // Tesoura (treliça simples) + telhado vermelho com beiral
  const beiralC = Math.min(10, Math.max(num(ladoDe('esquerda').beiral) ?? 0, num(ladoDe('direita').beiral) ?? 0) * escalaC || 6);
  cor([0.55, 0.6, 0.63]);
  if (aguas === 1) {
    linha(cx, topoEsq, cx1, topoDir, 1.2);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const xA = cx + (cw / n) * i;
      const xB = cx + (cw / n) * (i + 1);
      const yA = topoEsq + (subida / n) * i;
      const yB = topoEsq + (subida / n) * (i + 1);
      linha(xA, topoEsq - 8, xB, yB - 2, 0.7);
      linha(xA, yA - 2, xA, topoEsq - 8, 0.7);
    }
    linha(cx, topoEsq - 8, cx1, topoEsq - 8, 1.2);
  } else {
    linha(cx, cy + ch, cx1, cy + ch, 1.2); // banzo inferior
    const n = 8;
    for (let i = 0; i < n; i++) {
      const xA = cx + (cw / n) * i;
      const xB = cx + (cw / n) * (i + 1);
      const yTopo = (x: number) => cumeeira - Math.abs(x - (cx + cw / 2)) * (subida / (cw / 2 || 1));
      linha(xA, cy + ch, xB, yTopo(xB) - 2, 0.7);
      linha(xB, cy + ch, xB, yTopo(xB) - 2, 0.7);
    }
  }
  cor(VERMELHO);
  if (aguas === 1) {
    linha(cx - beiralC, topoEsq - (beiralC * subida) / (cw || 1), cx1 + beiralC, topoDir + (beiralC * subida) / (cw || 1), 2.6);
  } else {
    linha(cx - beiralC, cy + ch - (beiralC * subida) / (cw / 2 || 1), cx + cw / 2, cumeeira, 2.6);
    linha(cx + cw / 2, cumeeira, cx1 + beiralC, cy + ch - (beiralC * subida) / (cw / 2 || 1), 2.6);
  }
  // Platibanda nas laterais, se marcada
  for (const [l, x] of [['esquerda', cx], ['direita', cx1]] as Array<[Lado, number]>) {
    if (ladoDe(l).platibanda !== true) continue;
    const base = l === 'direita' && aguas === 1 ? topoDir : cy + ch;
    cor([0.97, 0.89, 0.85], false);
    retangulo(x - 4, base, 8, 14, true);
    cor(VERMELHO);
    retangulo(x - 4, base, 8, 14, false, 1);
  }
  // Calhas laterais
  for (const [l, x] of [['esquerda', cx], ['direita', cx1]] as Array<[Lado, number]>) {
    if (ladoDe(l).calha !== true) continue;
    const base = l === 'direita' && aguas === 1 ? topoDir : cy + ch;
    cor(AZUL_CALHA);
    linha(x - 7, base - 3, x + 7, base - 3, 2.4);
  }

  // Mezanino no corte
  if (temMezanino) {
    const nivel = cy + Math.min(ch - 10, 3.2 * escalaC);
    cor(LARANJA, false);
    retangulo(cx, nivel - 3, cw, 5, true);
    cor(GRAFITE, false);
    texto(cx + 8, nivel + 7, 8.5, 'F2', 'Mezanino');
  }

  // Cotas: vão embaixo, pé-direito na lateral
  cor(CINZA);
  const cotaY = cy - 26;
  linha(cx, cotaY, cx1, cotaY, 0.8);
  linha(cx, cotaY - 4, cx, cotaY + 4, 0.8);
  linha(cx1, cotaY - 4, cx1, cotaY + 4, 0.8);
  cor(GRAFITE, false);
  textoCentro(cx + cw / 2, cotaY - 14, 9.5, 'F1', `Vão ${m(galpao.largura)}`);
  cor(CINZA);
  const cotaX = cx1 + 20;
  linha(cotaX, cy, cotaX, cy + ch, 0.8);
  linha(cotaX - 4, cy, cotaX + 4, cy, 0.8);
  linha(cotaX - 4, cy + ch, cotaX + 4, cy + ch, 0.8);
  cor(GRAFITE, false);
  textoRot(cotaX + 12, cy + ch / 2, -90, 9.5, 'F1', `Pé-direito ${m(galpao.peDireito)}`);
  cor(CINZA, false);
  textoCentro(cx + cw / 2, painelY + painelH - 42, 9, 'F1', `${aguas} água(s) · inclinação ${inclinacao}%`);

  // Legenda (mesma do site)
  const legenda: Array<[string, [number, number, number], boolean]> = [
    ['Divisa', VERMELHO, false],
    ['Portão', [0.62, 0.66, 0.7], false],
    ['Beiral/marquise', CINZA, true],
    ['Calha', AZUL_CALHA, false],
    ['Mezanino', AMBAR, false],
  ];
  let lx = 42;
  const ly = painelY - 26;
  cor(GRAFITE, false);
  texto(lx, ly, 9.5, 'F2', 'Legenda:');
  lx += 52;
  for (const [nome, rgb, tracejado] of legenda) {
    cor(rgb);
    linha(lx, ly + 3, lx + 20, ly + 3, nome === 'Mezanino' ? 6 : 3, tracejado);
    cor(GRAFITE, false);
    texto(lx + 25, ly, 9.5, 'F1', nome);
    lx += 25 + largTexto(nome, 9.5) + 18;
  }

  // Resumo dos lados
  let sy = ly - 26;
  cor(GRAFITE, false);
  texto(42, sy, 11, 'F2', 'Lados do galpão');
  sy -= 16;
  for (const l of LADOS) {
    const d = ladoDe(l);
    const campo = (f: string, valor: string) => (ns[`lados.${l}.${f}`] === true ? 'não sei' : valor);
    const bits = [
      `divisa ${campo('divisa', simNao(d.divisa).toLowerCase())}`,
      `alvenaria ${campo('alvenaria', ({ nao: 'não', blocos: 'blocos', placas: 'placas' } as Obj)[String(d.alvenaria)] as string ?? '—')}`,
    ];
    const portoes = Array.isArray(d.portoes) ? (d.portoes as Obj[]) : [];
    const qtdPortoes = portoes.reduce((s, p) => s + (num(p.qtd) ?? 0), 0);
    if (qtdPortoes) bits.push(`${qtdPortoes} portão(ões)`);
    if ((num(d.beiral) ?? 0) > 0) bits.push(`beiral ${m(d.beiral)}`);
    if ((num(d.marquise) ?? 0) > 0) bits.push(`marquise ${m(d.marquise)}`);
    if (d.telha) bits.push('fechamento com telha');
    bits.push(`platibanda ${campo('platibanda', simNao(d.platibanda).toLowerCase())}`);
    bits.push(`calha ${campo('calha', simNao(d.calha).toLowerCase())}`);
    cor(CINZA, false);
    texto(42, sy, 9.5, 'F2', LN[l]);
    cor(ladosPendentes.includes(l) ? VERMELHO : GRAFITE, false);
    texto(110, sy, 9.5, 'F1', bits.join(' · ').slice(0, 96));
    sy -= 15;
  }
  if (ladoALadoPendente) {
    cor(VERMELHO, false);
    texto(42, sy - 2, 9.5, 'F2', 'Pendência: completar o Lado a lado depois (a solicitação não travou por isso).');
    sy -= 16;
  }

  cor(CINZA, false);
  texto(42, 52, 9, 'F1', 'Esquema ilustrativo a partir da ficha de solicitação. Não é projeto: medidas e estrutura são confirmadas pelo engenheiro.');
  texto(42, 38, 9, 'F1', `Gerado em ${new Date().toLocaleDateString('pt-BR')} pelo Renovar Sistema.`);

  const conteudo = ops.join('\n');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /ExtGState << /GS0 7 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
    '<< /Type /ExtGState /ca 0.45 /CA 0.45 >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objetos.forEach((corpo, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${corpo}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  // Latin-1 byte a byte (WinAnsi): acentos preservados.
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}

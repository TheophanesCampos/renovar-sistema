// Resumo da solicitação em PDF (sem serviço pago, sem dependência):
// gera um PDF simples e válido com os dados da ficha e o esquema do
// galpão em planta e corte desenhado com vetores do próprio PDF.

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

// PDF usa WinAnsi: mantém acentos do português e troca o resto.
const winAnsi = (s: string): string =>
  s
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/×/g, 'x')
    .replace(/[^\x00-\xFF]/g, '?');
const escPdf = (s: string): string =>
  winAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

export function gerarResumoPdf(ficha: { codigo: string | null; dados: Obj }): Uint8Array {
  const d = ficha.dados;
  const cliente = obj(d.cliente);
  const obra = obj(d.obra);
  const galpao = obj(d.galpao);
  const telhado = obj(galpao.telhado);
  const adicionais = obj(d.adicionais);
  const mezanino = obj(d.mezanino);
  const lados = obj(d.lados);

  const largura = num(galpao.largura) ?? 10;
  const comprimento = num(galpao.comprimento) ?? 35;
  const peDireito = num(galpao.peDireito) ?? 6;
  const aguas = num(telhado.aguas) === 1 ? 1 : 2;
  const inclinacao = num(telhado.inclinacaoPct) ?? 20;

  const marcados = [
    ['piso', 'Piso'],
    ['baldrame', 'Vigas baldrames'],
    ['marquise', 'Marquise'],
    ['anexo', 'Anexo'],
    ['mezanino', 'Mezanino'],
  ]
    .filter(([k]) => adicionais[k] === true)
    .map(([, nome]) => nome);

  const linhas: Array<[string, string]> = [
    ['Cliente', txt(cliente.nome)],
    ['Telefone', txt(cliente.telefone)],
    ['E-mail', txt(cliente.email)],
    ['Cidade', txt(obra.cidade)],
    [
      'Terreno',
      num(obra.terrenoLargura) && num(obra.terrenoComprimento)
        ? `${m(obra.terrenoLargura)} x ${m(obra.terrenoComprimento)} (${Math.round((num(obra.terrenoLargura) as number) * (num(obra.terrenoComprimento) as number))} m2)`
        : txt(obra.tamanhoTerreno),
    ],
    ['Localizacao', txt(obra.endereco ?? obra.localizacao)],
    ['Galpao', `${m(galpao.largura)} x ${m(galpao.comprimento)} - pe-direito ${m(galpao.peDireito)}`],
    ['Uso', txt(galpao.uso)],
    ['Pavimentos', txt(galpao.pavimentos)],
    ['Telhado', `${aguas} agua(s), inclinacao ${inclinacao}%${telhado.telha ? ', telha ' + txt(telhado.telha) : ''}`],
    ['Adicionais', marcados.length ? marcados.join(', ') : 'Nenhum'],
    [
      'Mezanino',
      adicionais.mezanino === true
        ? `${txt(mezanino.tipo)}${mezanino.tipo === 'parcial' ? ` de ${m(mezanino.de)} a ${m(mezanino.ate)} da frente` : ''}`
        : 'Nao',
    ],
    ['Captacao de agua', simNao(d.captacaoAgua)],
    ['Prazo desejado', txt(obra.prazoDesejadoData)],
    ['Observacoes', txt(d.observacoes).slice(0, 180)],
  ];

  const ops: string[] = [];
  const texto = (x: number, y: number, tamanho: number, fonte: 'F1' | 'F2', s: string) =>
    ops.push(`BT /${fonte} ${tamanho} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${escPdf(s)}) Tj ET`);
  const linha = (x1: number, y1: number, x2: number, y2: number, larguraLinha = 1) =>
    ops.push(`${larguraLinha} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
  const retangulo = (x: number, y: number, w: number, h: number, preencher = false) =>
    ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re ${preencher ? 'f' : 'S'}`);
  const cor = (r: number, g: number, b: number, traco = true) =>
    ops.push(`${r} ${g} ${b} ${traco ? 'RG' : 'rg'}`);

  // Cabecalho Renovar
  cor(0.14, 0.15, 0.18, false);
  retangulo(0, 782, 595, 60, true);
  cor(1, 1, 1, false);
  texto(42, 812, 20, 'F2', 'RENOVAR');
  texto(42, 794, 11, 'F1', 'Resumo da solicitacao de orcamento');
  texto(430, 812, 13, 'F2', ficha.codigo ?? '');
  cor(0.72, 0.07, 0.11, false);
  retangulo(0, 776, 595, 6, true);

  // Dados
  cor(0.14, 0.15, 0.18, false);
  let y = 748;
  for (const [rotulo, valor] of linhas) {
    cor(0.4, 0.44, 0.48, false);
    texto(42, y, 10, 'F1', rotulo);
    cor(0.14, 0.15, 0.18, false);
    texto(170, y, 10.5, 'F2', valor.slice(0, 72));
    y -= 17;
  }

  // Planta (vista de cima): frente embaixo, rua embaixo.
  const plantaY = 250;
  texto(42, plantaY + 205, 13, 'F2', 'Planta - esquema do galpao');
  const escalaP = Math.min(210 / largura, 180 / comprimento);
  const pw = largura * escalaP;
  const ph = comprimento * escalaP;
  const px = 70;
  const py = plantaY;
  cor(0.14, 0.15, 0.18);
  retangulo(px, py, pw, ph);
  // Modulos entre porticos (ate ~7 m)
  const nModulos = Math.max(1, Math.ceil(comprimento / 7));
  cor(0.75, 0.78, 0.8);
  for (let i = 1; i < nModulos; i++) linha(px, py + (ph / nModulos) * i, px + pw, py + (ph / nModulos) * i, 0.6);
  // Mezanino
  if (adicionais.mezanino === true) {
    cor(0.95, 0.78, 0.35, false);
    if (mezanino.tipo === 'total') retangulo(px + 2, py + 2, pw - 4, ph - 4, true);
    else {
      const de = Math.max(0, num(mezanino.de) ?? 0);
      const ate = Math.min(comprimento, num(mezanino.ate) ?? comprimento);
      if (ate > de) retangulo(px + 2, py + de * escalaP, pw - 4, (ate - de) * escalaP, true);
    }
    cor(0.14, 0.15, 0.18, false);
    texto(px + 6, py + 8, 9, 'F1', 'Mezanino');
  }
  // Portoes na frente
  const frente = obj(lados.frente);
  const portoes = Array.isArray(frente.portoes) ? (frente.portoes as Obj[]) : [];
  cor(0.72, 0.07, 0.11);
  portoes.forEach((portao, i) => {
    const qtd = Math.min(4, Math.max(1, Math.round(num(portao.qtd) ?? 1)));
    for (let q = 0; q < qtd; q++) {
      const gw = Math.min(pw / (qtd + 1) * 0.8, (num(portao.largura) ?? 4) * escalaP);
      const centro = px + (pw / (qtd + 1)) * (q + 1);
      linha(centro - gw / 2, py, centro + gw / 2, py, 3);
    }
    void i;
  });
  cor(0.14, 0.15, 0.18, false);
  texto(px, py - 16, 10, 'F1', `Frente (rua) - largura ${m(galpao.largura)}`);
  texto(px + pw + 10, py + ph / 2, 10, 'F1', `Comprimento ${m(galpao.comprimento)}`);

  // Corte (portico): paredes, telhado 1 ou 2 aguas, mezanino.
  const corteX = 350;
  const corteY = 250;
  texto(corteX, plantaY + 205, 13, 'F2', 'Corte - esquema do galpao');
  const escalaC = Math.min(200 / largura, 150 / (peDireito + largura * (inclinacao / 100) * 0.6));
  const cw = largura * escalaC;
  const ch = peDireito * escalaC;
  const subida = largura * (inclinacao / 100) * escalaC;
  cor(0.14, 0.15, 0.18);
  linha(corteX - 12, corteY, corteX + cw + 12, corteY, 1.4); // piso
  linha(corteX, corteY, corteX, corteY + ch, 2.4); // pilar esquerdo
  linha(corteX + cw, corteY, corteX + cw, corteY + ch, 2.4); // pilar direito
  cor(0.72, 0.07, 0.11);
  if (aguas === 1) {
    linha(corteX - 8, corteY + ch, corteX + cw + 8, corteY + ch + subida, 2.4);
  } else {
    linha(corteX - 8, corteY + ch, corteX + cw / 2, corteY + ch + subida / 2, 2.4);
    linha(corteX + cw / 2, corteY + ch + subida / 2, corteX + cw + 8, corteY + ch, 2.4);
  }
  if (adicionais.mezanino === true) {
    const nivel = corteY + Math.min(ch - 8, 3.2 * escalaC);
    cor(0.9, 0.45, 0.1);
    linha(corteX, nivel, corteX + cw, nivel, 3);
    cor(0.14, 0.15, 0.18, false);
    texto(corteX + 6, nivel + 6, 9, 'F1', 'Mezanino');
  }
  cor(0.14, 0.15, 0.18, false);
  texto(corteX, corteY - 16, 10, 'F1', `Vao ${m(galpao.largura)} - pe-direito ${m(galpao.peDireito)}`);

  texto(42, 205, 9.5, 'F1', 'Esquema ilustrativo a partir da ficha de solicitacao. Nao e projeto: medidas e estrutura sao confirmadas pelo engenheiro.');
  texto(42, 190, 9.5, 'F1', `Gerado em ${new Date().toLocaleDateString('pt-BR')} pelo Renovar Sistema.`);

  const conteudo = ops.join('\n');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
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
  // Latin-1 byte a byte (WinAnsi).
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}

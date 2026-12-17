// Base única de geração PDF-1.4 (sem dependências) compartilhada entre
// resumo-pdf.ts (ficha técnica + prévia vetorial) e planilha-pdf.ts
// (planilha comercial com valor). Unifica WinAnsi, cores, conversão de
// caminhos SVG (incluindo curvas quadráticas Q -> cúbicas c exatas) e
// montagem de objetos/xref [R-01, F-27].

/** Normaliza texto para WinAnsi (Latin-1): preserva acentos pt-BR. */
export const winAnsi = (s: string): string =>
  s
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/✓/g, 'ok')
    .replace(/[^\x00-\xFF]/g, '?');

/** Escapa string WinAnsi para literal PDF `(...)`. */
export const escPdf = (s: string): string =>
  winAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Converte cor hexadecimal `#RGB` ou `#RRGGBB` para tripla RGB 0..1. */
export const rgbDe = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [
    parseInt(v.slice(0, 2), 16) / 255,
    parseInt(v.slice(2, 4), 16) / 255,
    parseInt(v.slice(4, 6), 16) / 255,
  ];
};

/** Formata cor hexadecimal como string RGB PDF `"r g b"`. */
export const corPdf = (hex: string): string =>
  rgbDe(hex).map((n) => n.toFixed(3)).join(' ');

/**
 * Converte um atributo `d` de `<path>` SVG (comandos M, L, H, V, Q, C, A, Z)
 * para operadores de caminho PDF. Curvas quadráticas `Q` são elevadas de forma
 * exata para Bézier cúbicas `c` (1/3 + 2/3), sem aproximação [F-27].
 */
export function svgPathParaPdfOps(
  d: string,
  X: (x: number) => number,
  Y: (y: number) => number,
  f: (n: number) => string = (n) => n.toFixed(2),
): string[] {
  const tokens = (d || '').match(/[MLHVQCAZ]|-?[\d.]+(?:e-?\d+)?/g) || [];
  const cmds: string[] = [];
  let i = 0;
  let atual: [number, number] = [0, 0];
  let inicio: [number, number] = [0, 0];
  const n = (): number => Number(tokens[i++]);
  let implicito = 'L';

  while (i < tokens.length) {
    let cmd = tokens[i];
    if (/^[MLHVQCAZ]$/.test(cmd)) {
      i++;
      implicito = cmd === 'M' ? 'L' : cmd;
    } else {
      cmd = implicito;
    }
    if (cmd === 'M') {
      atual = [n(), n()];
      inicio = atual;
      cmds.push(`${f(X(atual[0]))} ${f(Y(atual[1]))} m`);
    } else if (cmd === 'L') {
      atual = [n(), n()];
      cmds.push(`${f(X(atual[0]))} ${f(Y(atual[1]))} l`);
    } else if (cmd === 'H') {
      atual = [n(), atual[1]];
      cmds.push(`${f(X(atual[0]))} ${f(Y(atual[1]))} l`);
    } else if (cmd === 'V') {
      atual = [atual[0], n()];
      cmds.push(`${f(X(atual[0]))} ${f(Y(atual[1]))} l`);
    } else if (cmd === 'Q') {
      const q: [number, number] = [n(), n()];
      const fim: [number, number] = [n(), n()];
      const c1: [number, number] = [
        atual[0] + (2 / 3) * (q[0] - atual[0]),
        atual[1] + (2 / 3) * (q[1] - atual[1]),
      ];
      const c2: [number, number] = [
        fim[0] + (2 / 3) * (q[0] - fim[0]),
        fim[1] + (2 / 3) * (q[1] - fim[1]),
      ];
      cmds.push(`${f(X(c1[0]))} ${f(Y(c1[1]))} ${f(X(c2[0]))} ${f(Y(c2[1]))} ${f(X(fim[0]))} ${f(Y(fim[1]))} c`);
      atual = fim;
    } else if (cmd === 'C') {
      const c1: [number, number] = [n(), n()];
      const c2: [number, number] = [n(), n()];
      const fim: [number, number] = [n(), n()];
      cmds.push(`${f(X(c1[0]))} ${f(Y(c1[1]))} ${f(X(c2[0]))} ${f(Y(c2[1]))} ${f(X(fim[0]))} ${f(Y(fim[1]))} c`);
      atual = fim;
    } else if (cmd === 'A') {
      const rx = n();
      i += 3;
      const sweep = n();
      const fim: [number, number] = [n(), n()];
      const centro: [number, number] =
        tokens[i] === 'L'
          ? [Number(tokens[i + 1]), Number(tokens[i + 2])]
          : [(atual[0] + fim[0]) / 2, (atual[1] + fim[1]) / 2];
      let a0 = Math.atan2(atual[1] - centro[1], atual[0] - centro[0]);
      let a1 = Math.atan2(fim[1] - centro[1], fim[0] - centro[0]);
      if (sweep === 1 && a1 < a0) a1 += Math.PI * 2;
      if (sweep === 0 && a1 > a0) a1 -= Math.PI * 2;
      for (let j = 1; j <= 8; j++) {
        const a = a0 + ((a1 - a0) * j) / 8;
        cmds.push(`${f(X(centro[0] + rx * Math.cos(a)))} ${f(Y(centro[1] + rx * Math.sin(a)))} l`);
      }
      atual = fim;
    } else if (cmd === 'Z') {
      cmds.push('h');
      atual = inicio;
    }
  }
  return cmds;
}

/**
 * Renderiza o SVG vetorial da logotipo oficial (polígonos, polilinhas e paths)
 * como operadores PDF na posição (x, y) com largura w (proporção 1200×640).
 */
export function opsSvgLogo(svg: string, x: number, y: number, w: number): string[] {
  const ops: string[] = [];
  const k = w / 1200;
  const h = 640 * k;
  const X = (v: number): number => x + v * k;
  const Y = (v: number): number => y + h - v * k;
  const f = (n: number): string => n.toFixed(2);

  for (const m of svg.matchAll(/<polygon points="([^"]+)" fill="([^"]+)"\/>/g)) {
    const pts = m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number));
    if (!pts.length) continue;
    ops.push(
      `${corPdf(m[2])} rg`,
      `${f(X(pts[0][0]))} ${f(Y(pts[0][1]))} m`,
      ...pts.slice(1).map((p) => `${f(X(p[0]))} ${f(Y(p[1]))} l`),
      'h f',
    );
  }
  for (const m of svg.matchAll(/<polyline points="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="([\d.]+)"/g)) {
    const pts = m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number));
    if (!pts.length) continue;
    ops.push(
      `${corPdf(m[2])} RG ${(Number(m[3]) * k).toFixed(2)} w`,
      `${f(X(pts[0][0]))} ${f(Y(pts[0][1]))} m`,
      ...pts.slice(1).map((p) => `${f(X(p[0]))} ${f(Y(p[1]))} l`),
      'S',
    );
  }
  for (const m of svg.matchAll(/<path d="([^"]+)" fill="([^"]+)"\/>/g)) {
    const cmds = svgPathParaPdfOps(m[1], X, Y, f);
    if (cmds.length) ops.push(`${corPdf(m[2])} rg`, ...cmds, 'f');
  }
  return ops;
}

/**
 * Monta um arquivo PDF-1.4 A4 (595×842 pt) com fontes Helvetica (F1) e
 * Helvetica-Bold (F2) em WinAnsiEncoding, tabela xref e saída Latin-1 byte a byte.
 */
export function montarPdf(
  paginas: string[][],
  opcoes: { comExtGState?: boolean } = {},
): Uint8Array {
  const objetos: string[] = [];
  const add = (s: string): number => {
    objetos.push(s);
    return objetos.length;
  };
  const fonte1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fonte2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const gsId = opcoes.comExtGState ? add('<< /Type /ExtGState /ca 0.45 /CA 0.45 >>') : null;
  const resExtra = gsId ? ` /ExtGState << /GS0 ${gsId} 0 R >>` : '';

  const paginasIds: number[] = [];
  for (const pagina of paginas) {
    const conteudo = pagina.join('\n');
    const streamId = add(`<< /Length ${winAnsi(conteudo).length} >>\nstream\n${conteudo}\nendstream`);
    paginasIds.push(
      add(
        `<< /Type /Page /Parent PAGINAS /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fonte1} 0 R /F2 ${fonte2} 0 R >>${resExtra} >> /Contents ${streamId} 0 R >>`,
      ),
    );
  }
  const paginasId = add(
    `<< /Type /Pages /Kids [${paginasIds.map((i) => `${i} 0 R`).join(' ')}] /Count ${paginasIds.length} >>`,
  );
  const catalogoId = add(`<< /Type /Catalog /Pages ${paginasId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objetos.forEach((corpo, i) => {
    offsets.push(winAnsi(pdf).length);
    pdf += `${i + 1} 0 obj\n${corpo.replace('PAGINAS', `${paginasId} 0 R`)}\nendobj\n`;
  });
  const xref = winAnsi(pdf).length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objetos.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root ${catalogoId} 0 R >>\nstartxref\n${xref}\n%%EOF`;

  const textoFinal = winAnsi(pdf);
  const bytes = new Uint8Array(textoFinal.length);
  for (let i = 0; i < textoFinal.length; i++) bytes[i] = textoFinal.charCodeAt(i) & 0xff;
  return bytes;
}

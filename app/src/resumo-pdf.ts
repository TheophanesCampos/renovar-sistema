// Resumo da solicitação em PDF (sem serviço pago, sem dependência).
// Planta e corte são EXATAMENTE os da prévia geométrica do site: vêm da
// fonte única app/public/previa/desenho.js (resumoDaFicha + svgPlanta +
// svgPortico), convertidos de SVG para comandos vetoriais do PDF aqui.
// Nada de desenho paralelo: mudou a prévia, mudou o PDF junto.
// Galpão pré-moldado: viga maciça inclinada sobre os pilares, sem treliça.
import { resumoDaFicha, svgPlanta, svgPortico } from '../public/previa/desenho.js';
import { ladosPendentes } from './obra-base';


// Logotipo oficial da Renovar (app/public/logo/renovar-logo-dark.svg,
// versão clara para o cabeçalho grafite), embutida sem redesenhar.
// Teste confere que é idêntica ao arquivo oficial.
export const LOGO_RENOVAR_SVG = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1200\" height=\"640\" viewBox=\"0 0 1200 640\" fill=\"none\">\n  <polygon points=\"98.00,50.00 115.00,50.00 115.00,211.20 156.00,211.20 156.00,231.20 122.00,267.20 122.00,482.00 98.00,482.00\" fill=\"#CBD2DA\"/>\n  <polygon points=\"1085.00,50.00 1102.00,50.00 1102.00,482.00 1078.00,482.00 1078.00,267.20 1044.00,231.20 1044.00,211.20 1085.00,211.20\" fill=\"#CBD2DA\"/>\n  <polygon points=\"89.00,485.20 131.00,485.20 142.00,559.20 162.00,578.20 162.00,593.20 58.00,593.20 58.00,578.20 78.00,559.20\" fill=\"#B5BEC8\"/>\n  <polygon points=\"1069.00,485.20 1111.00,485.20 1122.00,559.20 1142.00,578.20 1142.00,593.20 1038.00,593.20 1038.00,578.20 1058.00,559.20\" fill=\"#B5BEC8\"/>\n  <polygon points=\"118.20,172.00 600.00,80.00 1081.80,172.00 1081.80,208.00 1044.00,208.00 714.72,143.91 485.28,143.91 156.00,208.00 118.20,208.00\" fill=\"#E2E7ED\"/>\n  <polygon points=\"119.20,148.08 124.40,148.08 124.40,160.88 144.00,160.88 144.00,148.08 149.20,148.08 149.20,167.08 119.20,172.81\" fill=\"#F4F6F8\"/>\n  <polygon points=\"1050.80,148.08 1056.00,148.08 1056.00,160.88 1075.60,160.88 1075.60,148.08 1080.80,148.08 1080.80,172.81 1050.80,167.08\" fill=\"#F4F6F8\"/>\n  <polygon points=\"160.38,164.76 171.67,162.60 170.76,157.83 167.49,158.46 166.29,152.19 169.56,151.56 168.80,147.58 157.51,149.73 158.27,153.72 161.54,153.09 162.74,159.36 159.47,159.99\" fill=\"#F4F6F8\"/>\n  <polygon points=\"1039.62,164.76 1028.33,162.60 1029.24,157.83 1032.51,158.46 1033.71,152.19 1030.44,151.56 1031.20,147.58 1042.49,149.73 1041.73,153.72 1038.46,153.09 1037.26,159.36 1040.53,159.99\" fill=\"#F4F6F8\"/>\n  <polygon points=\"262.87,145.19 274.17,143.03 273.26,138.26 269.98,138.88 268.78,132.62 272.06,131.99 271.30,128.00 260.00,130.16 260.76,134.15 264.04,133.52 265.24,139.79 261.96,140.42\" fill=\"#F4F6F8\"/>\n  <polygon points=\"937.13,145.19 925.83,143.03 926.74,138.26 930.02,138.88 931.22,132.62 927.94,131.99 928.70,128.00 940.00,130.16 939.24,134.15 935.96,133.52 934.76,139.79 938.04,140.42\" fill=\"#F4F6F8\"/>\n  <polygon points=\"365.36,125.62 376.66,123.46 375.75,118.69 372.47,119.31 371.28,113.05 374.55,112.42 373.79,108.43 362.49,110.59 363.26,114.58 366.53,113.95 367.73,120.22 364.45,120.84\" fill=\"#F4F6F8\"/>\n  <polygon points=\"834.64,125.62 823.34,123.46 824.25,118.69 827.53,119.31 828.72,113.05 825.45,112.42 826.21,108.43 837.51,110.59 836.74,114.58 833.47,113.95 832.27,120.22 835.55,120.84\" fill=\"#F4F6F8\"/>\n  <polygon points=\"467.86,106.05 479.15,103.89 478.24,99.12 474.97,99.74 473.77,93.48 477.05,92.85 476.28,88.86 464.99,91.02 465.75,95.01 469.03,94.38 470.22,100.65 466.95,101.27\" fill=\"#F4F6F8\"/>\n  <polygon points=\"732.14,106.05 720.85,103.89 721.76,99.12 725.03,99.74 726.23,93.48 722.95,92.85 723.72,88.86 735.01,91.02 734.25,95.01 730.97,94.38 729.78,100.65 733.05,101.27\" fill=\"#F4F6F8\"/>\n  <polygon points=\"570.35,86.48 581.65,84.32 580.74,79.55 577.46,80.17 576.26,73.90 579.54,73.28 578.78,69.29 567.48,71.45 568.24,75.44 571.52,74.81 572.72,81.08 569.44,81.70\" fill=\"#F4F6F8\"/>\n  <polygon points=\"629.65,86.48 618.35,84.32 619.26,79.55 622.54,80.17 623.74,73.90 620.46,73.28 621.22,69.29 632.52,71.45 631.76,75.44 628.48,74.81 627.28,81.08 630.56,81.70\" fill=\"#F4F6F8\"/>\n  <polyline points=\"138.70,150.41 600.00,62.33 1061.30,150.41\" fill=\"none\" stroke=\"#F4F6F8\" stroke-width=\"5.20\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\"/>\n  <path d=\"M227.15999999999997 450.05419310875834V298.8650066256545H268.783689612015Q284.0892615769712 298.8650066256545 295.2884605757196 302.224766325279Q306.48765957446807 305.58452602490354 312.7405456821026 314.26390524893355Q318.99343178973714 322.94328447296357 318.99343178973714 338.8088163878572Q318.99343178973714 348.14148222014757 317.50020525657067 355.42096156933405Q316.00697872340425 362.70044091852054 311.9939324155194 368.020060442926Q307.98088610763455 373.33967996733156 300.5147534418022 376.8860929836019L321.23327158948683 450.05419310875834H286.7024080100125L270.09026282853563 382.2990391663303H260.57094367959945V450.05419310875834ZM260.57094367959945 363.0737475518122H269.90360951188984Q276.9964355444305 363.0737475518122 280.91615519399244 360.55392777709375Q284.8358748435544 358.0341080023753 286.42242803504377 353.27444842790726Q288.00898122653314 348.5147888534392 288.00898122653314 341.79526945419013Q288.00898122653314 332.0892969886081 284.4625682102628 326.6763508058797Q280.9161551939925 321.2634046231513 271.39683604505626 321.2634046231513H260.57094367959945Z M347.5513892365457 450.05419310875834V298.8650066256545H415.4931964956195V321.63671125644294H380.96233291614516V359.15402790225016H407.280450563204V382.2990391663303H380.96233291614516V427.46914179461567H415.8665031289111V450.05419310875834Z M442.18462077596996 450.05419310875834V298.8650066256545H465.7029386733417L496.6873892365457 371.6598001175193V298.8650066256545H524.3120801001252V450.05419310875834H501.7270287859825L470.7425782227785 371.6598001175193V450.05419310875834Z M600.4666332916145 452.29403290850803Q583.481181476846 452.29403290850803 573.5885556946182 446.32112677584223Q563.6959299123905 440.3482206431764 559.4029036295369 429.14902164442793Q555.1098773466833 417.9498226456795 555.1098773466833 402.4575973640775V346.2749490536895Q555.1098773466833 330.5960704554417 559.4029036295369 319.58352477333904Q563.6959299123905 308.5709790912364 573.5885556946182 302.6913996168935Q583.481181476846 296.8118201425506 600.4666332916145 296.8118201425506Q617.6387384230288 296.8118201425506 627.6246908635794 302.6913996168935Q637.6106433041301 308.5709790912364 641.9036695869837 319.58352477333904Q646.1966958698373 330.5960704554417 646.1966958698373 346.2749490536895V402.4575973640775Q646.1966958698373 417.9498226456795 641.9036695869837 429.14902164442793Q637.6106433041301 440.3482206431764 627.6246908635794 446.32112677584223Q617.6387384230288 452.29403290850803 600.4666332916145 452.29403290850803ZM600.4666332916145 428.5890616944905Q605.6929261576971 428.5890616944905 608.1194192740926 425.97591526144925Q610.5459123904881 423.3627688284079 611.2925256570713 419.2563958622002Q612.0391389236546 415.1500228959924 612.0391389236546 410.8569966131388V338.06220312127397Q612.0391389236546 333.5825235217746 611.2925256570713 329.56947721388974Q610.5459123904881 325.5564309060049 608.1194192740926 322.94328447296357Q605.6929261576971 320.3301380399223 600.4666332916145 320.3301380399223Q595.6136470588235 320.3301380399223 593.187153942428 322.94328447296357Q590.7606608260326 325.5564309060049 590.0140475594493 329.56947721388974Q589.267434292866 333.5825235217746 589.267434292866 338.06220312127397V410.8569966131388Q589.267434292866 415.1500228959924 589.9207209011264 419.2563958622002Q590.5740075093868 423.3627688284079 592.9071739674594 425.97591526144925Q595.2403404255319 428.5890616944905 600.4666332916145 428.5890616944905Z M692.3000650813517 450.05419310875834 665.0486808510639 298.8650066256545H693.6066382978723L709.8454768460575 401.52433078084846L724.964395494368 298.8650066256545H755.2022327909888L727.5775419274092 450.05419310875834Z M760.6151789737171 450.05419310875834 789.1731364205257 298.8650066256545H827.2504130162704L855.4350638297873 450.05419310875834H824.637266583229L819.5976270337923 418.1364759623253H797.3858823529412L792.1595894868585 450.05419310875834ZM800.3723354192741 398.1645710812239H816.4245206508135L808.3984280350438 339.1821230211488Z M878.7667284105132 450.05419310875834V298.8650066256545H920.3904180225283Q935.6959899874844 298.8650066256545 946.8951889862328 302.224766325279Q958.0943879849813 305.58452602490354 964.3472740926159 314.26390524893355Q970.6001602002505 322.94328447296357 970.6001602002505 338.8088163878572Q970.6001602002505 348.14148222014757 969.1069336670839 355.42096156933405Q967.6137071339175 362.70044091852054 963.6006608260327 368.020060442926Q959.5876145181478 373.33967996733156 952.1214818523155 376.8860929836019L972.8400000000001 450.05419310875834H938.3091364205258L921.6969912390489 382.2990391663303H912.1776720901128V450.05419310875834ZM912.1776720901128 363.0737475518122H921.5103379224031Q928.6031639549437 363.0737475518122 932.5228836045058 360.55392777709375Q936.4426032540676 358.0341080023753 938.029156445557 353.27444842790726Q939.6157096370464 348.5147888534392 939.6157096370464 341.79526945419013Q939.6157096370464 332.0892969886081 936.0692966207761 326.6763508058797Q932.5228836045058 321.2634046231513 923.0035644555695 321.2634046231513H912.1776720901128Z\" fill=\"#E82C36\"/>\n</svg>";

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


// ---------- Conversor SVG (da prévia) -> comandos do PDF ----------
// Estilos espelham as classes .d-* do index.html (mesma cara do site).
type Estilo = { fill?: string; stroke?: string; largura?: number; tracejado?: number[]; fonte?: number };
const ESTILOS: Record<string, Estilo> = {
  'd-tes': { fill: '#C9CFCB', stroke: '#14202B', largura: 1.3 },
  'd-pil': { fill: '#DCE0DD', stroke: '#14202B', largura: 1.3 },
  'd-oit': { fill: '#B8121B', stroke: '#14202B', largura: 1 },
  'd-pino': { fill: '#FFFFFF', stroke: '#14202B', largura: 1.3 },
  'd-cal': { fill: '#B8BFBA', stroke: '#14202B', largura: 1 },
  'd-sap': { fill: '#9AA39D', stroke: '#14202B', largura: 1 },
  'd-terreno': { fill: 'none', stroke: '#55626E', largura: 1, tracejado: [4, 4] },
  'd-eixo': { fill: 'none', stroke: '#9AA39D', largura: 1, tracejado: [6, 4] },
  'd-cota': { fill: 'none', stroke: '#55626E', largura: 1 },
  'd-nivel': { fill: 'none', stroke: '#55626E', largura: 1, tracejado: [6, 3] },
  'd-txt': { fill: '#14202B', fonte: 12 },
  'd-lar': { fill: '#5B6470' },
  'd-laje': { fill: '#B8BFBA', stroke: '#14202B', largura: 1.2 },
  'd-viga-mz': { fill: '#D8B36A', stroke: '#14202B', largura: 1 },
  'd-sec-apoio': { fill: '#D8B36A', stroke: '#14202B', largura: 1, tracejado: [3, 2] },
  'd-sec-fech': { fill: '#F7E4D9', stroke: '#B8121B', largura: 1.2, tracejado: [3, 2] },
  'd-sec-borda': { fill: '#E8ECEE', stroke: '#55626E', largura: 1.2, tracejado: [3, 2] },
  'd-sec-bald': { fill: '#DCE0DD', stroke: '#14202B', largura: 1.2, tracejado: [3, 2] },
  'd-plat': { fill: '#F7E4D9', stroke: '#B8121B', largura: 1.2 },
  'd-vento': { fill: 'none', stroke: '#B8121B', largura: 2 },
  'd-ponta': { fill: '#B8121B' },
  'd-titulo': { fill: '#14202B', fonte: 15 },
  'd-cota-vermelha': { fill: 'none', stroke: '#D71920', largura: 1 },
  'd-txt-vermelho': { fill: '#D71920' },
  'd-solo': { fill: '#F1EDE4', stroke: 'none' },
  'd-terreno-linha': { fill: 'none', stroke: '#14202B', largura: 1.6 },
  'd-baldrame': { fill: '#C9CFCB', stroke: '#14202B', largura: 1.2 },
  'd-terca': { fill: 'none', stroke: '#3B4652', largura: 1.6 },
  'd-terca-corte': { fill: '#14202B', stroke: '#14202B', largura: 1 },
  'd-vt-planta': { fill: '#8E979E', stroke: '#14202B', largura: 0.8 },
  'd-baldrame-planta': { fill: 'none', stroke: '#6E777F', largura: 5 },
  'd-contorno': { fill: 'none', stroke: '#14202B', largura: 1.6, tracejado: [5, 3] },
  'd-sapata-planta': { fill: '#C9CFCB', stroke: '#14202B', largura: 1 },
  'd-sapata-linha': { fill: 'none', stroke: '#55626E', largura: 0.8 },
  'd-rua': { fill: '#E3E7EB', stroke: '#9AA39D', largura: 1 },
  'd-piso': { fill: '#EEF1F3', stroke: 'none' },
  'd-mez-planta': { fill: '#F6E3B8', stroke: '#B7791F', largura: 1 },
  'd-divisa': { fill: 'none', stroke: '#B8121B', largura: 3 },
  'd-calha': { fill: 'none', stroke: '#2B7BB9', largura: 2 },
  'd-beiral': { fill: 'none', stroke: '#55626E', largura: 1.2, tracejado: [5, 3] },
  'd-portao': { fill: '#D8DEE5', stroke: '#14202B', largura: 1 },
  'd-nivel-circulo': { fill: '#FFFFFF', stroke: '#14202B', largura: 1 },
  'd-nivel-azul': { fill: '#1E9BE0', stroke: 'none' },
};
const rgbDe = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(v.slice(0, 2), 16) / 255, parseInt(v.slice(2, 4), 16) / 255, parseInt(v.slice(4, 6), 16) / 255];
};
const desescapar = (s: string): string =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** Desenha o SVG da prévia (planta/corte) na área dada do PDF, vetorial. */
function desenharSvgNoPdf(
  ops: string[],
  svg: string,
  area: { x: number; y: number; w: number; h: number },
  texto: (x: number, y: number, tamanho: number, fonte: 'F1' | 'F2', s: string) => void,
  largTexto: (s: string, tamanho: number, negrito?: boolean) => number,
  semFundo = false,
): void {
  const vb = /viewBox="([\d.\s-]+)"/.exec(svg);
  const [, , vbW, vbH] = (vb ? vb[1].trim().split(/\s+/).map(Number) : [0, 0, 680, 420]) as number[];
  const k = Math.min(area.w / vbW, area.h / vbH);
  const ox = area.x + (area.w - vbW * k) / 2;
  const topo = area.y + area.h - (area.h - vbH * k) / 2;
  const X = (x: number) => ox + x * k;
  const Y = (y: number) => topo - y * k;
  const f = (n: number) => n.toFixed(2);

  if (!semFundo) {
    // Fundo igual ao da prévia no site (#FAFBFA com borda).
    const fundo = rgbDe('#FAFBFA');
    ops.push(`${fundo[0]} ${fundo[1]} ${fundo[2]} rg ${f(area.x)} ${f(area.y)} ${f(area.w)} ${f(area.h)} re f`);
    const borda = rgbDe('#D8DEE5');
    ops.push(`${borda[0]} ${borda[1]} ${borda[2]} RG 0.8 w ${f(area.x)} ${f(area.y)} ${f(area.w)} ${f(area.h)} re S`);
  }
  ops.push(`q ${f(area.x)} ${f(area.y)} ${f(area.w)} ${f(area.h)} re W n`);

  const semDefs = svg.replace(/<defs>[\s\S]*?<\/defs>/g, '');
  const re = /<(rect|circle|line|polygon|polyline|path|text)\b([^>]*?)(?:\/>|>([^<]*)<\/text>)/g;
  let mt: RegExpExecArray | null;
  while ((mt = re.exec(semDefs)) !== null) {
    const tag = mt[1];
    const attrs: Record<string, string> = {};
    for (const a of mt[2].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    const estilo: Estilo = {};
    for (const cls of (attrs.class || '').split(/\s+/)) Object.assign(estilo, ESTILOS[cls] || {});
    if (attrs.fill) estilo.fill = attrs.fill;
    if (attrs.stroke) estilo.stroke = attrs.stroke;
    if (attrs['stroke-width']) estilo.largura = Number(attrs['stroke-width']);
    if (attrs['stroke-dasharray']) estilo.tracejado = attrs['stroke-dasharray'].split(/[\s,]+/).map(Number);
    if (attrs.style) {
      for (const par of attrs.style.split(';')) {
        const [chave, valor] = par.split(':').map((t) => t && t.trim());
        if (chave === 'fill') estilo.fill = valor;
        if (chave === 'stroke') estilo.stroke = valor;
      }
    }
    const numA = (nome: string) => Number(attrs[nome] || 0);
    const pintar = (caminho: string) => {
      const temFill = estilo.fill && estilo.fill !== 'none';
      const temStroke = estilo.stroke && estilo.stroke !== 'none';
      if (temFill) { const c = rgbDe(estilo.fill as string); ops.push(`${f(c[0])} ${f(c[1])} ${f(c[2])} rg`); }
      if (temStroke) { const c = rgbDe(estilo.stroke as string); ops.push(`${f(c[0])} ${f(c[1])} ${f(c[2])} RG`); }
      const dash = estilo.tracejado ? `[${estilo.tracejado.map((d) => f(d * k)).join(' ')}] 0 d` : '[] 0 d';
      const largura = Math.max(0.35, (estilo.largura || 1) * k);
      ops.push(`${dash} ${f(largura)} w ${caminho} ${temFill && temStroke ? 'B' : temFill ? 'f' : 'S'}`);
    };
    if (tag === 'rect') {
      const x = X(numA('x')), yTopo = Y(numA('y')), w = numA('width') * k, h = numA('height') * k;
      pintar(`${f(x)} ${f(yTopo - h)} ${f(w)} ${f(h)} re`);
    } else if (tag === 'circle') {
      const cx = X(numA('cx')), cy = Y(numA('cy')), r = numA('r') * k, c = 0.5523 * r;
      pintar(
        `${f(cx + r)} ${f(cy)} m ${f(cx + r)} ${f(cy + c)} ${f(cx + c)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c ` +
        `${f(cx - c)} ${f(cy + r)} ${f(cx - r)} ${f(cy + c)} ${f(cx - r)} ${f(cy)} c ` +
        `${f(cx - r)} ${f(cy - c)} ${f(cx - c)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c ` +
        `${f(cx + c)} ${f(cy - r)} ${f(cx + r)} ${f(cy - c)} ${f(cx + r)} ${f(cy)} c h`,
      );
    } else if (tag === 'line') {
      pintar(`${f(X(numA('x1')))} ${f(Y(numA('y1')))} m ${f(X(numA('x2')))} ${f(Y(numA('y2')))} l`);
    } else if (tag === 'polygon' || tag === 'polyline') {
      const pts = (attrs.points || '').trim().split(/\s+/).map((par) => par.split(',').map(Number));
      if (pts.length) pintar(pts.map(([x, y], i) => `${f(X(x))} ${f(Y(y))} ${i === 0 ? 'm' : 'l'}`).join(' ') + (tag === 'polygon' ? ' h' : ''));
    } else if (tag === 'path') {
      // Caminhos do desenho e da logotipo oficial: M, L, H, V, Q, C, A, Z.
      const tokens = (attrs.d || '').match(/[MLHVQCAZ]|-?[\d.]+(?:e-?\d+)?/g) || [];
      const cmds: string[] = [];
      let i = 0;
      let atual: [number, number] = [0, 0];
      let inicio: [number, number] = [0, 0];
      const n = () => Number(tokens[i++]);
      let implicito = 'L';
      while (i < tokens.length) {
        // Coordenadas repetidas sem letra repetem o comando (M vira L).
        let cmd = tokens[i];
        if (/^[MLHVQCAZ]$/.test(cmd)) { i++; implicito = cmd === 'M' ? 'L' : cmd; }
        else cmd = implicito;
        if (cmd === 'M') {
          atual = [n(), n()]; inicio = atual;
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
          const c1: [number, number] = [atual[0] + (2 / 3) * (q[0] - atual[0]), atual[1] + (2 / 3) * (q[1] - atual[1])];
          const c2: [number, number] = [fim[0] + (2 / 3) * (q[0] - fim[0]), fim[1] + (2 / 3) * (q[1] - fim[1])];
          cmds.push(`${f(X(c1[0]))} ${f(Y(c1[1]))} ${f(X(c2[0]))} ${f(Y(c2[1]))} ${f(X(fim[0]))} ${f(Y(fim[1]))} c`);
          atual = fim;
        } else if (cmd === 'C') {
          const c1: [number, number] = [n(), n()];
          const c2: [number, number] = [n(), n()];
          const fim: [number, number] = [n(), n()];
          cmds.push(`${f(X(c1[0]))} ${f(Y(c1[1]))} ${f(X(c2[0]))} ${f(Y(c2[1]))} ${f(X(fim[0]))} ${f(Y(fim[1]))} c`);
          atual = fim;
        } else if (cmd === 'A') {
          const rx = n(); i += 3; const sweep = n();
          const fim: [number, number] = [n(), n()];
          const centro: [number, number] =
            tokens[i] === 'L' ? [Number(tokens[i + 1]), Number(tokens[i + 2])] : [(atual[0] + fim[0]) / 2, (atual[1] + fim[1]) / 2];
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
      if (cmds.length) pintar(cmds.join(' '));
    } else if (tag === 'text') {
      const conteudo = desescapar(mt[3] || '');
      if (!conteudo) continue;
      const tamanho = Math.max(4.5, (Number(attrs['font-size']) || estilo.fonte || 12) * k);
      const c = rgbDe(estilo.fill && estilo.fill !== 'none' ? estilo.fill : '#14202B');
      ops.push(`${f(c[0])} ${f(c[1])} ${f(c[2])} rg`);
      let x = X(numA('x'));
      const anchor = attrs['text-anchor'] || 'start';
      if (anchor === 'middle') x -= largTexto(conteudo, tamanho) / 2;
      else if (anchor === 'end') x -= largTexto(conteudo, tamanho);
      texto(x, Y(numA('y')), tamanho, 'F1', conteudo);
    }
  }
  ops.push('Q');
}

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

  const aguas = num(telhado.aguas) === 1 ? 1 : 2;
  const tecnico = obj(d.tecnico);
  // Inclinação que vale é a técnica (engenheiro).
  const inclinacao = num(tecnico.inclinacaoPct) ?? num(telhado.inclinacaoPct) ?? 20;
  const temMezanino = adicionais.mezanino === true || (mezanino.tipo != null && mezanino.tipo !== 'nao');

  // Lado a lado pendente: pulado ou com resposta faltando (sem "não sei").
  const pendentes = ladosPendentes(d) as Lado[];
  const ladoALadoPendente = pendentes.length > 0;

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
    ['Galpão', `${m(galpao.largura)} x ${m(galpao.comprimento)}${(() => {
      const naves = obj(galpao.naves);
      const larguras = Array.isArray(naves.larguras) ? naves.larguras.map(num).filter((v) => v) : [];
      return larguras.length > 1 ? ` · ${larguras.length} naves (${larguras.map((v) => String(v).replace('.', ',')).join('+')})` : '';
    })()} · pé-direito ${m(galpao.peDireito)}`],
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
    ['Lado a lado', ladoALadoPendente ? `Pendente: completar ${pendentes.map((l) => LN[l].toLowerCase()).join(', ')}` : 'Completo'],
    ['Observações', txt(d.observacoes)],
  ];

  let ops: string[] = [];
  const paginas: string[][] = [];
  const f1 = (n: number) => n.toFixed(1);
  const texto = (x: number, y: number, tamanho: number, fonte: 'F1' | 'F2', s: string) =>
    ops.push(`BT /${fonte} ${tamanho} Tf ${f1(x)} ${f1(y)} Td (${escPdf(s)}) Tj ET`);
  // Largura aproximada da Helvetica para centralizar rótulos.
  const largTexto = (s: string, tamanho: number, negrito = false) =>
    s.length * tamanho * (negrito ? 0.58 : 0.52);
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

  const cabecalho = () => {
    cor(GRAFITE, false);
    retangulo(0, 782, 595, 60, true);
    desenharSvgNoPdf(ops, LOGO_RENOVAR_SVG, { x: 36, y: 784, w: 104, h: 56 }, texto, largTexto, true);
    cor([1, 1, 1], false);
    texto(152, 805, 14, 'F2', 'Resumo da solicitação de orçamento');
    if (ficha.codigo) texto(553 - largTexto(ficha.codigo, 13, true), 812, 13, 'F2', ficha.codigo);
    cor(VERMELHO, false);
    retangulo(0, 776, 595, 6, true);
  };
  cabecalho();

  // Dados em duas colunas
  const quebrarDuasLinhas = (s: string, maxPorLinha: number): [string, string] => {
    const limpo = s.replace(/\s+/g, ' ').trim();
    if (limpo.length <= maxPorLinha) return [limpo, ''];
    const corte = limpo.lastIndexOf(' ', maxPorLinha);
    const idx = corte > Math.floor(maxPorLinha * 0.5) ? corte : maxPorLinha;
    const l1 = limpo.slice(0, idx).trim();
    const resto = limpo.slice(idx).trim();
    const l2 = resto.length > maxPorLinha ? `${resto.slice(0, maxPorLinha - 3).trimEnd()}...` : resto;
    return [l1, l2];
  };
  let y = 756;
  const metade = Math.ceil(linhas.length / 2);
  let obsDuasLinhas = false;
  linhas.forEach(([rotulo, valor], i) => {
    const col = i < metade ? 0 : 1;
    const yy = y - (i % metade) * 21;
    const x = col === 0 ? 42 : 308;
    cor(CINZA, false);
    texto(x, yy, 8.5, 'F1', rotulo.toUpperCase());
    cor(rotulo === 'Lado a lado' && ladoALadoPendente ? VERMELHO : GRAFITE, false);
    if (rotulo === 'Observações' && valor !== '—' && valor.length > 44) {
      const [l1, l2] = quebrarDuasLinhas(valor, 48);
      texto(x, yy - 11, 9.5, 'F2', l1);
      if (l2) {
        texto(x, yy - 22, 9.5, 'F2', l2);
        obsDuasLinhas = true;
      }
    } else {
      texto(x, yy - 11, 10.5, 'F2', valor.slice(0, 44));
    }
  });
  const fimDados = y - metade * 21 - (obsDuasLinhas ? 15 : 4);


  // ---------- Planta e corte: os MESMOS da prévia do site ----------
  // Fonte única: resumoDaFicha + svgPlanta/svgPortico de desenho.js.
  const resumo = resumoDaFicha(d);
  const larguraUtil = 511;
  // Duas páginas para planta e corte em estilo de peças ficarem legíveis:
  // página 1 dados + planta grande; página 2 corte grande + lados.
  const plantaH = 424;
  const plantaY = fimDados - 12 - plantaH;
  painel(42, plantaY, larguraUtil, plantaH, 'Planta de locação / cobertura — esquema de peças');
  desenharSvgNoPdf(ops, svgPlanta(resumo), { x: 50, y: plantaY + 10, w: larguraUtil - 16, h: plantaH - 46 }, texto, largTexto);
  cor(GRAFITE, false);
  texto(42, plantaY - 28, 11, 'F2', 'Leitura das peças');
  cor(CINZA, false);
  texto(42, plantaY - 46, 9.5, 'F1', 'P = pilar · S = sapata · V = viga de baldrame/contorno · VT = viga do pórtico · TE = terça · T = toco do baldrame.');
  texto(42, plantaY - 62, 9.5, 'F1', 'Eixos por letra ao longo do comprimento e por número na largura. Frente/rua à esquerda.');
  texto(42, plantaY - 78, 9.5, 'F1', 'Peças esquemáticas da solicitação: seções, armação e fundação são dimensionadas no anteprojeto.');
  texto(42, 34, 9, 'F1', 'Página 1 de 2 · Planta em estilo de peças: eixos, pilares, sapatas, vigas e terças.');
  paginas.push(ops);
  ops = [];
  cabecalho();
  const corteH = 424;
  const corteY = 756 - corteH;
  painel(42, corteY, larguraUtil, corteH, 'Corte do pórtico — esquema de peças');
  desenharSvgNoPdf(ops, svgPortico(resumo), { x: 50, y: corteY + 10, w: larguraUtil - 16, h: corteH - 46 }, texto, largTexto);

  // Resumo dos lados
  let sy = corteY - 28;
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
    const fech = obj(obj(tecnico.fechamentoLados)[l]);
    if (num(fech.alvenariaAltura)) bits.push(`altura ${m(fech.alvenariaAltura)}`);
    if (d.telha) bits.push(`fechamento com telha${num(fech.telhaDe) || num(fech.telhaAte) ? ` de ${m(fech.telhaDe)} até ${m(fech.telhaAte)}` : ''}`);
    if (l === 'esquerda' || l === 'direita') bits.push(`platibanda ${campo('platibanda', simNao(d.platibanda).toLowerCase())}`);
    bits.push(`calha ${campo('calha', simNao(d.calha).toLowerCase())}`);
    cor(CINZA, false);
    texto(42, sy, 9.5, 'F2', LN[l]);
    cor(pendentes.includes(l) ? VERMELHO : GRAFITE, false);
    texto(110, sy, 9.5, 'F1', bits.join(' · ').slice(0, 96));
    sy -= 15;
  }
  if (ladoALadoPendente) {
    cor(VERMELHO, false);
    texto(42, sy - 2, 9.5, 'F2', 'Pendência: completar o Lado a lado depois (a solicitação não travou por isso).');
    sy -= 16;
  }

  sy -= 12;
  cor(GRAFITE, false);
  texto(42, sy, 11, 'F2', 'Níveis e fundação');
  sy -= 18;
  cor(CINZA, false);
  texto(42, sy, 9.5, 'F1', 'Térreo no nível 0,00; sapata e cálice abaixo do térreo; início do console no pé-direito da ficha.');
  sy -= 16;
  texto(42, sy, 9.5, 'F1', 'Quando a profundidade da base não vem na ficha, o desenho mostra a fundação enterrada sem inventar cota.');
  texto(42, 30, 9, 'F1', 'Esquema ilustrativo a partir da ficha de solicitação. Não é projeto: medidas e estrutura são confirmadas pelo engenheiro.');
  const agoraLocal = new Date(Date.now() - 3 * 3600_000); // America/Sao_Paulo = UTC-3
  const dataHojeBR = `${String(agoraLocal.getUTCDate()).padStart(2, '0')}/${String(agoraLocal.getUTCMonth() + 1).padStart(2, '0')}/${agoraLocal.getUTCFullYear()}`;
  texto(42, 16, 9, 'F1', `Página 2 de 2 · Gerado em ${dataHojeBR} pelo Renovar Sistema.`);
  paginas.push(ops);

  const conteudos = paginas.map((pagina) => pagina.join('\n'));
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 8 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /ExtGState << /GS0 7 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${conteudos[0].length} >>\nstream\n${conteudos[0]}\nendstream`,
    '<< /Type /ExtGState /ca 0.45 /CA 0.45 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /ExtGState << /GS0 7 0 R >> >> /Contents 9 0 R >>',
    `<< /Length ${conteudos[1].length} >>\nstream\n${conteudos[1]}\nendstream`,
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

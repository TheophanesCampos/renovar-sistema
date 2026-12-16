// Prévia geométrica do galpão alimentada pela ficha (E1).
// Reaproveita desenho.js (planta + corte do pórtico) e desenho3d.js (3D em
// SVG, arrastar para girar) da ferramenta de galpões do camposeng-tools,
// sem importar o app.js inteiro. Só ilustra o que a ficha diz; não calcula
// estrutura. Módulos entre pórticos: divisão simples em módulos de até 6 m,
// só para a prévia fazer sentido visual.
import { svgPlanta, svgPortico } from './desenho.js';
import { cenaGalpao, svg3d } from './desenho3d.js';

/** Resumo no formato que desenho.js/desenho3d.js esperam, a partir da ficha. */
export function resumoDaFicha(S) {
  const g = S.galpao || {};
  const largura = g.largura > 0 ? g.largura : 10;
  const comprimento = g.comprimento > 0 ? g.comprimento : 35;
  const altura = g.peDireito > 0 ? g.peDireito : 6;
  const umaAgua = g.telhado?.aguas === 1;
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
    inclinacao: 20,
    umaAgua,
    ladoAlto: 'dir',
    alturasEixos: umaAgua ? [altura, altura + largura * 0.2] : [altura, altura],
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

export function previaPlanta(S) {
  return svgPlanta(resumoDaFicha(S));
}

export function previaCorte(S) {
  return svgPortico(resumoDaFicha(S));
}

export function previa3d(S, az = -58, el = 24) {
  const r = resumoDaFicha(S);
  const pecas = cenaGalpao(r, { calhas: ['frente', 'fundo', 'esquerda', 'direita'].some((l) => S.lados?.[l]?.calha === true), laje: { b: 2.5, h: 0.3 } });
  return svg3d(pecas, { az, el, W: 720, H: 420 });
}

/**
 * Monta a prévia num elemento, com botões Planta/Corte/3D e arrastar para
 * girar no 3D. Devolve uma função para redesenhar quando a ficha mudar.
 */
export function montarPrevia(el, pegarFicha) {
  let vista = '3d';
  let az = -58;
  let el3d = 24;
  const desenhar = () => {
    const S = pegarFicha();
    const botoes = [['planta', 'Planta'], ['corte', 'Corte'], ['3d', '3D']]
      .map(([v, rotulo]) => `<button type="button" class="btn sm${vista === v ? ' pri' : ''}" data-vista="${v}">${rotulo}</button>`)
      .join(' ');
    const svg = vista === 'planta' ? previaPlanta(S) : vista === 'corte' ? previaCorte(S) : previa3d(S, az, el3d);
    el.innerHTML = `<div class="previa-botoes">${botoes}</div>
      <div class="previa-svg" ${vista === '3d' ? 'style="touch-action:none;cursor:grab" title="Arraste para girar"' : ''}>${svg}</div>
      <p class="hint">Prévia geométrica a partir da ficha (largura, comprimento, pé-direito, águas, mezanino e platibanda). Só ilustra; o projeto é do engenheiro.${vista === '3d' ? ' Arraste para girar.' : ''}</p>`;
    el.querySelectorAll('[data-vista]').forEach((b) => {
      b.addEventListener('click', () => { vista = b.dataset.vista; desenhar(); });
    });
    const caixa = el.querySelector('.previa-svg');
    if (vista === '3d' && caixa) {
      let arrastando = null;
      caixa.addEventListener('pointerdown', (e) => {
        arrastando = { x: e.clientX, y: e.clientY, az, el: el3d };
        caixa.setPointerCapture(e.pointerId);
      });
      caixa.addEventListener('pointermove', (e) => {
        if (!arrastando) return;
        az = arrastando.az + (e.clientX - arrastando.x) * 0.5;
        el3d = Math.max(-10, Math.min(80, arrastando.el + (e.clientY - arrastando.y) * 0.4));
        if (!caixa._raf) caixa._raf = requestAnimationFrame(() => {
          caixa._raf = null;
          caixa.innerHTML = previa3d(pegarFicha(), az, el3d);
        });
      });
      caixa.addEventListener('pointerup', () => { arrastando = null; });
      caixa.addEventListener('pointercancel', () => { arrastando = null; });
    }
  };
  desenhar();
  return desenhar;
}

// Prévia geométrica do galpão alimentada pela ficha (E1).
// Planta e corte vêm de desenho.js — a MESMA fonte única que gera o
// resumo em PDF no servidor (resumoDaFicha + svgPlanta + svgPortico).
// O 3D vem de desenho3d.js (arrastar para girar). Só ilustra o que a
// ficha diz; não calcula estrutura. Módulos entre pórticos: divisão
// simples em módulos de até 6 m, só para a prévia fazer sentido visual.
import { resumoDaFicha, svgPlanta, svgPortico } from './desenho.js';
import { cenaGalpao, svg3d } from './desenho3d.js';

export { resumoDaFicha };

export function previaPlanta(S) {
  return svgPlanta(resumoDaFicha(S));
}

export function previaCorte(S) {
  return svgPortico(resumoDaFicha(S));
}

export function previa3d(S, az = -58, el = 24) {
  const r = resumoDaFicha(S);
  const pecas = cenaGalpao(r, {
    calhas: {
      frente: S.lados?.frente?.calha === true,
      fundo: S.lados?.fundo?.calha === true,
      esquerda: S.lados?.esquerda?.calha === true,
      direita: S.lados?.direita?.calha === true,
    },
    laje: { b: 2.5, h: 0.3 },
  });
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
      <p class="hint">Prévia em estilo de peças a partir da ficha: eixos, pilares, sapatas, vigas e terças, como no resumo em PDF. Só ilustra; seções e fundação são dimensionadas no anteprojeto.${vista === '3d' ? ' Arraste para girar.' : ''}</p>`;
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

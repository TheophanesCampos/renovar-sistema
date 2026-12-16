import { describe, expect, it } from 'vitest';
import {
  deveGerarSolicitacao,
  prazoDaCiencia,
  prazoDesejadoDaFicha,
  validarNovaFicha,
} from '../src/solicitacoes';

describe('ficha gera a solicitação de orçamento (modelo unificado)', () => {
  it('ficha nova é solicitação por padrão, sem cadastro separado', () => {
    expect(validarNovaFicha(null)).toEqual({
      origem: 'solicitacao', etapa_atual: null, nota_origem: null,
    });
    expect(validarNovaFicha({})).toMatchObject({ origem: 'solicitacao' });
    expect(deveGerarSolicitacao('solicitacao')).toBe(true);
  });
  it('prazo desejado vem da própria ficha (data), sem redigitar', () => {
    expect(prazoDesejadoDaFicha({ obra: { prazoDesejadoData: '2026-12-20' } }))
      .toBe('2026-12-20');
    expect(prazoDesejadoDaFicha({ obra: { prazoDesejadoData: '20/12/2026' } })).toBeNull();
    expect(prazoDesejadoDaFicha({})).toBeNull();
    expect(prazoDesejadoDaFicha(null)).toBeNull();
  });
  it('obra em andamento entra em qualquer etapa e não gera solicitação', () => {
    const n = validarNovaFicha({ origem: 'cadastro_manual', etapa_atual: 'fabricacao' });
    expect(n.origem).toBe('cadastro_manual');
    expect(n.etapa_atual).toBe('fabricacao');
    expect(n.nota_origem).toContain('sem registro');
    expect(deveGerarSolicitacao(n.origem)).toBe(false);
  });
  it('ciência confirma o prazo desejado quando não há contraproposta', () => {
    expect(prazoDaCiencia('aguardando_ciencia', '2026-12-20', null))
      .toEqual({ ok: true, prazo_combinado: '2026-12-20' });
  });
  it('ciência aceita contraproposta e recusa repetir', () => {
    expect(prazoDaCiencia('aguardando_ciencia', '2026-12-20', '2026-12-23'))
      .toEqual({ ok: true, prazo_combinado: '2026-12-23' });
    expect(prazoDaCiencia('em_elaboracao', '2026-12-20', null).ok).toBe(false);
    expect(prazoDaCiencia('aguardando_ciencia', null, 'amanhã').ok).toBe(false);
  });
});

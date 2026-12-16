import { describe, expect, it } from 'vitest';
import { prazoDaCiencia, validarNovaSolicitacao } from '../src/solicitacoes';

describe('solicitação de orçamento (fatia demonstrável da E1)', () => {
  it('diretor pede com cliente, cidade e prazo desejado', () => {
    const n = validarNovaSolicitacao({
      cliente: '  Cliente A ', cidade: 'Eunápolis', prazo_desejado: '2026-12-20', descricao: 'galpão 20x40',
    });
    expect(n).toMatchObject({ cliente: 'Cliente A', prazo_desejado: '2026-12-20', origem: 'solicitacao' });
  });
  it('sem cliente ou com prazo inválido não entra', () => {
    expect(validarNovaSolicitacao({ cliente: ' ' })).toBeNull();
    expect(validarNovaSolicitacao({ cliente: 'A', prazo_desejado: '20/12/2026' })).toBeNull();
    expect(validarNovaSolicitacao(null)).toBeNull();
  });
  it('obra em andamento entra em qualquer etapa, sem exigir o passado', () => {
    const n = validarNovaSolicitacao({
      cliente: 'Obra X', origem: 'cadastro_manual', etapa_atual: 'fabricacao',
    });
    expect(n).toMatchObject({ origem: 'cadastro_manual', etapa_atual: 'fabricacao', prazo_desejado: null });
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

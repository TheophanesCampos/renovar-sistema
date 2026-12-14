import { describe, expect, it } from 'vitest';
import { formatarCodigo } from '../src/codigo';
import { nomePasta } from '../src/drive-nome';

describe('nomes', () => {
  it('formata o código da obra', () => {
    expect(formatarCodigo(2026, 7)).toBe('2026-007');
    expect(formatarCodigo(2026, 123)).toBe('2026-123');
  });
  it('monta o nome da pasta', () => {
    expect(nomePasta('2026-007', 'João da Silva', 'Eunápolis')).toBe('2026-007 João da Silva - Eunápolis');
  });
  it('tira caracteres proibidos e espaços repetidos', () => {
    expect(nomePasta('2026-008', 'A/B:  "C"', 'X|Y')).toBe('2026-008 A B C - X Y');
  });
});

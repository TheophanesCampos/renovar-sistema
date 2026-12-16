// Padrão da pasta no Drive: "AAAA-NNN Cliente - Cidade" (decidido em 2026-12-14).
const limpar = (t: string): string =>
  t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

export function nomePasta(codigo: string, cliente: string, cidade: string): string {
  return `${codigo} ${limpar(cliente)} - ${limpar(cidade)}`.slice(0, 120).trim();
}

export const SUBPASTAS = ['Comercial', 'Tecnico'] as const;

/** Pastas da obra (docs/proximos-passos.md), com permissão por pasta no servidor. */
export const PASTAS_OBRA = [
  'Cliente',
  'Arquitetonico',
  'Comercial',
  'Tecnico/Montagem',
  'Tecnico/Fabricacao',
] as const;
export type PastaObra = (typeof PASTAS_OBRA)[number];
export const ehPastaObra = (v: unknown): v is PastaObra =>
  typeof v === 'string' && (PASTAS_OBRA as readonly string[]).includes(v);

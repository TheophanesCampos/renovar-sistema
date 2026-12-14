// Padrão da pasta no Drive: "AAAA-NNN Cliente - Cidade" (decidido em 2026-12-14).
const limpar = (t: string): string =>
  t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

export function nomePasta(codigo: string, cliente: string, cidade: string): string {
  return `${codigo} ${limpar(cliente)} - ${limpar(cidade)}`.slice(0, 120).trim();
}

export const SUBPASTAS = ['Comercial', 'Tecnico'] as const;

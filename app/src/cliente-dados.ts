// Dados do contratante na ficha (decisões de 16/12/2026): pessoa física ou
// jurídica em caixinha, fácil de trocar até o contrato amarrar (orçamento
// pode nascer PF e o contrato sair PJ, sem perder histórico). CPF/CNPJ é
// opcional no orçamento, aparece na planilha só quando informado, vem da
// ficha ou do link do cliente como sugestão revisável, e é obrigatório só
// no contrato. Documento NÃO entra no JSON do Revit nem na tela do
// encarregado.

export type TipoPessoa = 'fisica' | 'juridica';

export const ehTipoPessoa = (v: unknown): v is TipoPessoa =>
  v === 'fisica' || v === 'juridica';

export const soDigitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '');

function digitoCpf(base: string, pesoInicial: number): number {
  let soma = 0;
  for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
}

export function cpfValido(v: unknown): boolean {
  const d = soDigitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  return digitoCpf(d.slice(0, 9), 10) === Number(d[9])
    && digitoCpf(d.slice(0, 10), 11) === Number(d[10]);
}

function digitoCnpj(base: string): number {
  let soma = 0;
  let peso = base.length - 7;
  for (let i = 0; i < base.length; i++) {
    soma += Number(base[i]) * peso;
    peso = peso === 2 ? 9 : peso - 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function cnpjValido(v: unknown): boolean {
  const d = soDigitos(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  return digitoCnpj(d.slice(0, 12)) === Number(d[12])
    && digitoCnpj(d.slice(0, 13)) === Number(d[13]);
}

/** Documento válido para o tipo escolhido (ou qualquer um, sem tipo). */
export function documentoValido(documento: unknown, tipo?: unknown): boolean {
  if (tipo === 'fisica') return cpfValido(documento);
  if (tipo === 'juridica') return cnpjValido(documento);
  return cpfValido(documento) || cnpjValido(documento);
}

export function formatarDocumento(documento: unknown): string | null {
  const d = soDigitos(documento);
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  return null;
}

/** Rótulo certo para a planilha; null quando não há documento (some). */
export function rotuloDocumento(tipo: unknown, documento: unknown): string | null {
  const formatado = formatarDocumento(documento);
  if (!formatado) return null;
  const rotulo = tipo === 'juridica' || soDigitos(documento).length === 14 ? 'CNPJ' : 'CPF';
  return `${rotulo}: ${formatado}`;
}

/** Máscara para histórico/auditoria: nunca registrar documento inteiro. */
export const documentoMascarado = (documento: unknown): string => {
  const d = soDigitos(documento);
  return d.length >= 4 ? `***${d.slice(-4)}` : '***';
};

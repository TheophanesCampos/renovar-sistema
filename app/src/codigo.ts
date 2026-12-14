// Número da obra: AAAA-NNN. É gerado no servidor, ao enviar a ficha (ver fichas.ts).
export const formatarCodigo = (ano: number, n: number): string =>
  `${ano}-${String(n).padStart(3, '0')}`;

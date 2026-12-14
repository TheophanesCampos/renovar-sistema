// Número da obra: AAAA-NNN, gerado no servidor.
export const formatarCodigo = (ano: number, n: number): string =>
  `${ano}-${String(n).padStart(3, '0')}`;

export async function proximoCodigo(db: D1Database, ano: number): Promise<string> {
  const r = await db
    .prepare(
      `INSERT INTO contadores (ano, ultimo) VALUES (?, 1)
       ON CONFLICT (ano) DO UPDATE SET ultimo = ultimo + 1
       RETURNING ultimo`,
    )
    .bind(ano)
    .first<{ ultimo: number }>();
  if (!r) throw new Error('contador sem resposta');
  return formatarCodigo(ano, r.ultimo);
}

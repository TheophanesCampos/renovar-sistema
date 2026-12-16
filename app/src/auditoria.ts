import type { Usuario } from './types';

/** Registro de ações: quem fez, atuando como qual função, o quê e quando. */
export async function registrarAuditoria(
  db: D1Database,
  u: Usuario,
  acao: string,
  entidade: string | null = null,
  entidadeId: string | null = null,
  detalhes: unknown = null,
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO auditoria (quando, ator_email, ator_tipo, funcao_atuada, acao, entidade, entidade_id, detalhes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        new Date().toISOString(),
        u.email,
        u.atuando_como ? 'desenvolvedor_atuando' : u.ator_tipo,
        u.atuando_como,
        acao,
        entidade,
        entidadeId,
        detalhes === null ? null : JSON.stringify(detalhes).slice(0, 2000),
      )
      .run();
  } catch (e) {
    // Auditoria nunca derruba a operação principal.
    console.error('auditoria falhou', e instanceof Error ? e.message : e);
  }
}

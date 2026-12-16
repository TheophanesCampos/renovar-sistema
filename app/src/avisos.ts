import type { Funcao } from './permissoes';
import type { Usuario } from './types';

// Eventos e fila de avisos (outbox). Toda mudança relevante gera um evento;
// o aviso nasce do evento e o canal de entrega é trocável sem tocar no fluxo:
// hoje sistema + botão de WhatsApp, amanhã o canal oficial atrás da mesma fila.

export interface NovoEvento {
  tipo: string;
  entidade: string;
  entidadeId: string;
  titulo: string;
  mensagem: string;
  link: string;
  /** Funções que recebem o aviso no sistema (quem fez a ação fica de fora). */
  destinatarios: Funcao[];
}

export async function registrarEvento(
  db: D1Database,
  ator: Usuario,
  ev: NovoEvento,
): Promise<void> {
  try {
    const agora = new Date().toISOString();
    const r = await db
      .prepare(
        `INSERT INTO eventos (tipo, entidade, entidade_id, payload, ator, criado_em)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(ev.tipo, ev.entidade, ev.entidadeId, JSON.stringify({ titulo: ev.titulo, mensagem: ev.mensagem, link: ev.link }), ator.email, agora)
      .run();
    const eventoId = r.meta.last_row_id;
    if (!ev.destinatarios.length) return;
    const marcas = ev.destinatarios.map(() => '?').join(',');
    const { results } = await db
      .prepare(
        `SELECT email, telefone FROM usuarios WHERE ativo = 1 AND perfil IN (${marcas}) AND email != ?`,
      )
      .bind(...ev.destinatarios, ator.email)
      .all<{ email: string; telefone: string | null }>();
    for (const d of results) {
      await db
        .prepare(
          `INSERT INTO avisos (evento_id, destinatario_email, canal, titulo, mensagem, link, telefone_destino, status, criado_em)
           VALUES (?, ?, 'sistema', ?, ?, ?, ?, 'pendente', ?)`,
        )
        .bind(eventoId, d.email, ev.titulo, ev.mensagem, ev.link, d.telefone, agora)
        .run();
    }
  } catch (e) {
    // Aviso nunca derruba a operação principal.
    console.error('evento/aviso falhou', e instanceof Error ? e.message : e);
  }
}

/** Só dígitos, com código do país; devolve null se não parecer telefone. */
export function normalizarTelefone(v: string | null | undefined): string | null {
  const d = String(v ?? '').replace(/\D/g, '');
  if (d.length < 10 || d.length > 15) return null;
  return d.length <= 11 ? `55${d}` : d;
}

/**
 * Link do botão de WhatsApp: abre a conversa certa com a mensagem pronta e o
 * link da pendência. Quem toca confere e aperta enviar, do próprio aparelho.
 */
export function linkWhatsApp(
  telefone: string,
  titulo: string,
  mensagem: string,
  link: string,
  origem: string,
): string {
  const texto = `${titulo}\n${mensagem}\n${origem}${link}`;
  return `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`;
}

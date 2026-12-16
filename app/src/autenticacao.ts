import { ehFuncao, ehPermissao, resolverPermissoes, type Funcao, type Permissao } from './permissoes';
import type { Env, Usuario } from './types';

interface LinhaUsuario {
  email: string;
  nome: string;
  perfil: Funcao;
  telefone: string | null;
  administrador: number;
}

/** Carrega a pessoa e resolve as permissões efetivas (pacote + ajustes). */
export async function carregarUsuario(env: Env, email: string): Promise<Usuario | null> {
  const u = await env.DB.prepare(
    'SELECT email, nome, perfil, telefone, administrador FROM usuarios WHERE email = ? AND ativo = 1',
  )
    .bind(email.toLowerCase())
    .first<LinhaUsuario>();
  if (!u) return null;
  const { results: ajustes } = await env.DB.prepare(
    'SELECT permissao, concedida FROM permissoes_usuario WHERE email = ?',
  )
    .bind(u.email)
    .all<{ permissao: string; concedida: number }>();
  return {
    email: u.email,
    nome: u.nome,
    perfil: u.perfil,
    perfil_real: u.perfil,
    telefone: u.telefone,
    administrador: u.administrador === 1,
    permissoes: resolverPermissoes(u.perfil, ajustes, u.administrador === 1),
    atuando_como: null,
    ator_tipo: 'usuario',
  };
}

/**
 * Modo desenvolvedor: só quem tem a permissão desenvolvedor.atuar pode atuar
 * como outra função, e passa a enxergar exatamente o pacote daquela função.
 * Devolve o usuário efetivo, ou null se a atuação não for permitida.
 */
export function atuarComo(u: Usuario, funcao: unknown): Usuario | null {
  if (!ehFuncao(funcao)) return null;
  if (funcao === u.perfil_real) return { ...u, atuando_como: null };
  if (!u.permissoes.includes('desenvolvedor.atuar')) return null;
  return {
    ...u,
    perfil: funcao,
    atuando_como: funcao,
    administrador: false,
    permissoes: resolverPermissoes(funcao),
  };
}

export const sha256hex = async (texto: string): Promise<string> => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Identidade do agente de IA por chave de serviço (Authorization: Bearer …).
 * No banco fica só o hash; as permissões são as da chave, nunca as de uma pessoa.
 */
export async function carregarAgente(env: Env, chave: string): Promise<Usuario | null> {
  if (!chave || chave.length < 16) return null;
  const hash = await sha256hex(chave);
  const k = await env.DB.prepare(
    'SELECT id, nome, permissoes FROM chaves_servico WHERE hash = ? AND ativo = 1',
  )
    .bind(hash)
    .first<{ id: string; nome: string; permissoes: string }>();
  if (!k) return null;
  let lista: unknown = [];
  try { lista = JSON.parse(k.permissoes); } catch { lista = []; }
  const permissoes = (Array.isArray(lista) ? lista.filter(ehPermissao) : []) as Permissao[];
  await env.DB.prepare('UPDATE chaves_servico SET ultimo_uso_em = ? WHERE id = ?')
    .bind(new Date().toISOString(), k.id)
    .run()
    .catch(() => undefined);
  return {
    email: `agente:${k.id}`,
    nome: k.nome,
    perfil: 'engenheiro', // função de referência; vale a lista de permissões da chave
    perfil_real: 'engenheiro',
    telefone: null,
    administrador: false,
    permissoes,
    atuando_como: null,
    ator_tipo: 'agente',
  };
}

import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Env } from '../../src/types';

/** Wrapper de D1 sobre node:sqlite (DatabaseSync) com last_row_id real e batch(). */
export class Preparado {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}

  bind(...params: unknown[]): Preparado {
    return new Preparado(this.db, this.sql, params);
  }

  async first<T>(): Promise<T | null> {
    const linha = this.db.prepare(this.sql).get(...(this.params as never[]));
    return (linha as T) ?? null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...(this.params as never[])) as T[] };
  }

  async run(): Promise<{ meta: { changes: number; last_row_id: number } }> {
    const r = this.db.prepare(this.sql).run(...(this.params as never[]));
    const id = this.db.prepare('SELECT last_insert_rowid() AS id').get() as { id: number };
    return { meta: { changes: Number(r.changes), last_row_id: Number(id.id) } };
  }
}

export function criarD1Mock(db: DatabaseSync): {
  prepare: (sql: string) => Preparado;
  batch: (preparados: Preparado[]) => Promise<Array<{ meta: { changes: number; last_row_id: number } }>>;
} {
  return {
    prepare: (sql: string) => new Preparado(db, sql),
    batch: async (preparados: Preparado[]) => {
      const saida = [];
      for (const p of preparados) saida.push(await p.run());
      return saida;
    },
  };
}

export interface OpcoesBancoDeTeste {
  /** SQL adicional executado após as migrações (e após os usuários padrão). */
  seedSql?: string;
  /** Caminhos de arquivos SQL extras executados após seedSql. */
  arquivosSeed?: string[];
  /** Se true (padrão), insere dev, diretor, engenheiro e encarregado de teste. */
  usuariosPadrao?: boolean;
}

const USUARIOS_PADRAO_SQL = `
  INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste) VALUES
    ('dev@exemplo.com', 'Dev (teste)', 'desenvolvedor', 1, '73999990000', 1, 1),
    ('diretor@exemplo.com', 'Diretor (teste)', 'diretor', 1, '73999990001', 1, 1),
    ('engenheiro@exemplo.com', 'Engenheiro (teste)', 'engenheiro', 1, '73999990002', 0, 1),
    ('encarregado@exemplo.com', 'Encarregado (teste)', 'encarregado', 1, '73999990003', 0, 1);
`;

export function criarBancoDeTeste(opcoes: OpcoesBancoDeTeste = {}): { env: Env; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  for (const arquivo of readdirSync('migrations').sort()) {
    db.exec(readFileSync(`migrations/${arquivo}`, 'utf8'));
  }
  if (opcoes.usuariosPadrao !== false) {
    db.exec(USUARIOS_PADRAO_SQL);
  }
  if (opcoes.seedSql) {
    db.exec(opcoes.seedSql);
  }
  for (const caminho of opcoes.arquivosSeed ?? []) {
    db.exec(readFileSync(caminho, 'utf8'));
  }
  const env = {
    DB: criarD1Mock(db),
    ASSETS: { fetch: async () => new Response('asset') },
    ACCESS_TEAM_DOMAIN: 'teste.cloudflareaccess.com',
    ACCESS_AUD: 'teste',
    GOOGLE_CLIENT_ID: 'teste',
    GOOGLE_REDIRECT_URI: 'http://localhost/api/drive/callback',
    GOOGLE_CLIENT_SECRET: 'teste',
    ENC_KEY: btoa('01234567890123456789012345678901'),
    DEV_EMAIL: 'dev@exemplo.com',
    AMBIENTE_TESTE: '1',
    ARQUIVOS_SIMULADOS: '1',
  } as unknown as Env;
  return { env, db };
}

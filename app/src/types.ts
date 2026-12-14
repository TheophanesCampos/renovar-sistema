export type Perfil = 'dono' | 'engenheiro' | 'encarregado';

export interface Usuario {
  email: string;
  nome: string;
  perfil: Perfil;
}

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ACCESS_TEAM_DOMAIN: string; // ex.: camposeng.cloudflareaccess.com
  ACCESS_AUD: string; // AUD do app no Cloudflare Access
  DEV_EMAIL?: string; // só em .dev.vars, nunca em produção
}

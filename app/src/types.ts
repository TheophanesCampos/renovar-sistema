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
  GOOGLE_CLIENT_ID: string;
  GOOGLE_REDIRECT_URI: string;
  GOOGLE_CLIENT_SECRET: string; // segredo do Worker
  ENC_KEY: string; // segredo do Worker: 32 bytes em base64
  DEV_EMAIL?: string; // só em .dev.vars, nunca em produção
}

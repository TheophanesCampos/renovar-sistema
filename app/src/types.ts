import type { Funcao, Permissao } from './permissoes';

/** Antes era 'dono' | 'engenheiro' | 'encarregado'; dono virou diretor na E0. */
export type Perfil = Funcao;

export interface Usuario {
  email: string; // identidade real de quem entrou
  nome: string;
  perfil: Perfil; // função efetiva (a atuada, no modo desenvolvedor)
  telefone: string | null;
  administrador: boolean;
  permissoes: Permissao[];
  /** Preenchido só quando o desenvolvedor está atuando como outra função. */
  atuando_como: Funcao | null;
  perfil_real: Perfil;
  /** 'agente' quando a chamada veio por chave de serviço do agente de IA. */
  ator_tipo: 'usuario' | 'agente';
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
  DEV_EMAIL?: string; // só em .dev.vars / ambiente de teste, nunca em produção
  AMBIENTE_TESTE?: string; // '1' só no Worker de teste (sem dados reais)
  RESPONSAVEL_TECNICO_NOME?: string; // cadastro fixo do responsável técnico (carimbo da prancha); vazio = plugin deixa em branco
  RESPONSAVEL_TECNICO_TITULO?: string; // ex.: Engenheiro Civil
  RESPONSAVEL_TECNICO_CREA?: string;
  ARQUIVOS_SIMULADOS?: string; // '1' só no teste sem Drive: arquivo fica no D1 de teste
}

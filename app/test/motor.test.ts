import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import app from '../src/index';
import {
  calcularOrcamentoMotor, conferirQuantitativos, dadosFichaMotor,
  MODELO_PRECOS, validarQuantitativos, type PrecoTabela,
} from '../src/motor-calculo';
import { gerarPlanilhaValorPdf, gerarPlanilhaValorXlsx } from '../src/motor-planilha';
import { podeUsarMotor } from '../src/motor';
import { resolverPermissoes } from '../src/permissoes';
import type { Env, Usuario } from '../src/types';

// Motor interno de orçamento: ferramenta do engenheiro. Fronteira dura —
// diretor/cliente/encarregado/agente nunca veem tabela, faixas, composições
// ou memória; diretor só baixa a planilha com valor da revisão aplicada.

const usuario = (perfil: Usuario['perfil'], extra: Partial<Usuario> = {}): Usuario => ({
  email: `${perfil}@exemplo.com`, nome: perfil, perfil, perfil_real: perfil,
  telefone: null, administrador: perfil === 'diretor',
  permissoes: resolverPermissoes(perfil), atuando_como: null, ator_tipo: 'usuario', ...extra,
});

describe('fronteira do motor (regra pura)', () => {
  it('só engenheiro/desenvolvedor usa o motor; diretor nem se concedendo', () => {
    expect(podeUsarMotor(usuario('engenheiro'))).toBe(true);
    expect(podeUsarMotor(usuario('desenvolvedor'))).toBe(true);
    expect(podeUsarMotor(usuario('diretor'))).toBe(false);
    expect(podeUsarMotor(usuario('encarregado'))).toBe(false);
    expect(podeUsarMotor(usuario('vendedor'))).toBe(false);
    expect(podeUsarMotor(usuario('financeiro'))).toBe(false);
    // Diretor administrador com a permissão concedida à mão: continua fora.
    const diretorConcedido = usuario('diretor', {
      permissoes: [...resolverPermissoes('diretor'), 'orcamento.motor'],
    });
    expect(podeUsarMotor(diretorConcedido)).toBe(false);
    // Agente de IA, mesmo com a permissão na chave: fora.
    const agente = usuario('engenheiro', { ator_tipo: 'agente' });
    expect(podeUsarMotor(agente)).toBe(false);
    // Desenvolvedor atuando como diretor enxerga como diretor: fora.
    const atuando = usuario('diretor', { perfil_real: 'desenvolvedor', atuando_como: 'diretor' });
    expect(podeUsarMotor(atuando)).toBe(false);
  });

  it('pacote do diretor/encarregado não traz orcamento.motor', () => {
    expect(resolverPermissoes('diretor')).not.toContain('orcamento.motor');
    expect(resolverPermissoes('encarregado')).not.toContain('orcamento.motor');
    expect(resolverPermissoes('engenheiro')).toContain('orcamento.motor');
  });
});

const tabelaExemplo = (): PrecoTabela[] => MODELO_PRECOS.map((m) => ({
  ...m,
  preco_min_centavos: 10_000, preco_max_centavos: 90_000, preco_padrao_centavos: 50_000,
}));

describe('cálculo do motor (regra pura)', () => {
  const ficha = dadosFichaMotor({
    galpao: { largura: 20, comprimento: 40, peDireito: 6, telhado: { aguas: 2, inclinacaoPct: 20 } },
    adicionais: { piso: { tem: true }, baldrame: { tem: true }, mezanino: { tipo: 'parcial' } },
    lados: { frente: { calha: true }, fundo: { calha: false }, esquerda: { calha: true }, direita: { calha: false } },
  });

  it('galpão padrão por R$/m² + adicionais por peça/área/comprimento', () => {
    const q = validarQuantitativos({
      identificacao: { obraCodigo: '2026-010', variante: 'Com baldrame', revisao: 'Rev. 00' },
      areas: { projecao_m2: 800, cobertura_m2: 840, laje_m2: 200, piso_m2: 800 },
      comprimentos: { calha_m: 80 },
      volumes: { baldrame_m3: 12 },
      pecas: [{ tipo: 'pilar', descricao: 'Pilares intermediários', quantidade: 4, comprimento_m: 6, volume_m3: 2.16 }],
      itens: [{ codigo: 'obra_civil_vb', descricao: 'Obras civis do secador', unidade: 'vb', quantidade: 1, preco: 50000 }],
      tecnico: { caimento: 'duas águas', vaosPorticos: [6.67, 7.5] },
    })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaExemplo());
    const codigos = r.itens.map((i) => i.codigo);
    expect(codigos).toContain('fundacao_m2');
    expect(codigos).toContain('estrutura_m2');
    expect(codigos).toContain('cobertura_m2');
    expect(codigos).toContain('calha_m');
    expect(codigos).toContain('baldrame_m3');
    expect(codigos).toContain('laje_m2');
    expect(codigos).toContain('peca_m3');
    expect(r.total_centavos).toBe(r.itens.reduce((s, i) => s + i.total_centavos, 0));
    expect(r.completo).toBe(true);
    // Pórtico acima de 7,20 m avisa, não bloqueia.
    expect(r.avisos.some((a) => a.includes('7,20'))).toBe(true);
  });

  it('conferência avisa divergência ficha x quantitativos, sem bloquear', () => {
    const q = validarQuantitativos({ areas: { projecao_m2: 500 } })!;
    const avisos = conferirQuantitativos(ficha, q);
    expect(avisos.some((a) => a.includes('difere da ficha'))).toBe(true);
    expect(avisos.some((a) => a.includes('Mezanino marcado'))).toBe(true);
    expect(avisos.some((a) => a.includes('Baldrame marcado'))).toBe(true);
  });

  it('quantitativos aceitam campos do contrato v1.1 sem exigir', () => {
    const q = validarQuantitativos({
      areas: { projecao_m2: 800 },
      tecnico: {
        caimento: 'uma água', secoesPilares: [{ secao: '30x35' }],
        fundacao: { tipo: 'sapata' }, solo: { descricao: 'argiloso' },
        afastamentos: { frente: 3 }, vaosPorticos: [7.2],
      },
      campo_desconhecido: 'ignorado',
    })!;
    expect(q.tecnico.caimento).toBe('uma água');
    expect(q.tecnico.vaosPorticos).toEqual([7.2]);
    expect(validarQuantitativos({ areas: { projecao_m2: 800 } })!.tecnico.vaosPorticos).toEqual([]);
    expect(validarQuantitativos('lixo')).toBeNull();
  });

  it('preço fora da faixa e item sem preço avisam; completo=false', () => {
    const tabela = tabelaExemplo().map((p) =>
      p.codigo === 'estrutura_m2' ? { ...p, preco_padrao_centavos: 0 } : p);
    const q = validarQuantitativos({ areas: { projecao_m2: 800, cobertura_m2: 840 } })!;
    const r = calcularOrcamentoMotor(ficha, q, tabela, { fundacao_m2: 999_999 });
    expect(r.completo).toBe(false);
    expect(r.avisos.some((a) => a.includes('fora da faixa'))).toBe(true);
    expect(r.avisos.some((a) => a.includes('sem preço'))).toBe(true);
  });

  it('planilha com valor não carrega faixa, tabela nem memória interna', () => {
    const q = validarQuantitativos({ areas: { projecao_m2: 800, cobertura_m2: 840 } })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaExemplo());
    const cab = {
      cliente: 'Cliente Exemplo', cidade: 'Eunápolis', codigoObra: '2026-010',
      variante: 'Padrão', revisaoRotulo: 'Rev. 00', dataEmissao: '2026-12-16T12:00:00.000Z',
      validadeDias: 15, largura: 20, comprimento: 40, peDireito: 6, areaM2: 800,
      prazoDias: 90, pagamento: '30/60/90', condicoes: '',
    };
    const xlsx = Buffer.from(gerarPlanilhaValorXlsx(cab, r.itens)).toString('utf8');
    // Fiel às planilhas dele: cabeçalho, medidas, resumo e bloco final.
    for (const trecho of [
      'PLANILHA ORÇAMENTÁRIA', 'CLIENTE: CLIENTE EXEMPLO', 'CPF/CNPJ:',
      'CONTRATADO: RENOVAR PREMOLDADOS E CONSTRUÇÕES LTDA', 'LOCAL DA OBRA: EUNÁPOLIS/BA',
      'MEDIDAS DO GALPÃO', 'Galpão pré-moldado térreo - h=6.00m',
      'ÁREA DAS CONSTRUÇÕES', 'ÁREA DA COBERTURA', 'ESTRUTURA GERAL',
      'Fundação em terreno com resistência igual ou superior a 2.0 kgf/cm²',
      'VALOR TOTAL', 'RESUMO DOS VALORES', 'PREÇO TOTAL',
      'Condições', 'Prazo de entrega: 90 DIAS', 'Pagamentos: 30/60/90',
      'Validade do orçamento: 15 dias', 'Obrigações do contratante',
      'Obrigações do contratado:', 'Considerações importantes:',
      'No aguardo de um parecer favorável', 'Cordialmente,',
      'Eunápolis/BA,  16 de dezembro de 2026',
      'Rua Padre João Galberto, 365', 'renovarconstrutora@gmail.com', 'Aptos',
    ]) expect(xlsx).toContain(trecho);
    expect(xlsx).not.toMatch(/faixa|margem|tabela de pre/i);
    const pdf = Buffer.from(gerarPlanilhaValorPdf(cab, r.itens)).toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    for (const trecho of [
      'PLANILHA ORÇAMENTÁRIA', 'CLIENTE: CLIENTE EXEMPLO', '16/12/2026',
      'MEDIDAS DO GALPÃO', 'RESUMO DOS VALORES', 'PREÇO TOTAL',
      'Obrigações do contratante', 'Considerações importantes:',
      'Eunápolis/BA,  16 de dezembro de 2026',
    ]) expect(pdf).toContain(trecho);
    expect(pdf).not.toMatch(/faixa|margem/i);
  });
});

// ---------- Integração: Worker inteiro + migrações reais ----------
class Preparado {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...params: unknown[]): Preparado { return new Preparado(this.db, this.sql, params); }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...(this.params as never[])) as T) ?? null;
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...(this.params as never[])) as T[] };
  }
  async run(): Promise<{ meta: { changes: number; last_row_id: number } }> {
    const r = this.db.prepare(this.sql).run(...(this.params as never[]));
    return { meta: { changes: Number(r.changes), last_row_id: 0 } };
  }
}

function bancoDeTeste(): { env: Env; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  for (const arquivo of readdirSync('migrations').sort()) {
    db.exec(readFileSync(`migrations/${arquivo}`, 'utf8'));
  }
  db.exec(`
    INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste) VALUES
      ('dev@exemplo.com', 'Dev (teste)', 'desenvolvedor', 1, NULL, 1, 1),
      ('diretor@exemplo.com', 'Diretor (teste)', 'diretor', 1, NULL, 1, 1),
      ('engenheiro@exemplo.com', 'Engenheiro (teste)', 'engenheiro', 1, NULL, 0, 1),
      ('encarregado@exemplo.com', 'Encarregado (teste)', 'encarregado', 1, NULL, 0, 1);
    INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem)
    VALUES ('obra-motor', 'TESTE-MOTOR', 'enviada', 'Cliente Exemplo', 'Eunápolis',
      '{"cliente":{"nome":"Cliente Exemplo"},"obra":{"cidade":"Eunápolis"},"galpao":{"largura":20,"comprimento":40,"peDireito":6,"telhado":{"aguas":2,"inclinacaoPct":20}},"adicionais":{"piso":{"tem":true},"baldrame":{"tem":true}},"lados":{"frente":{"calha":true}}}',
      2, 'diretor@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z', 'solicitacao');
    INSERT INTO solicitacoes_orcamento (id, ficha_id, cliente, cidade, descricao, status, origem, solicitado_por, criado_em, atualizado_em)
    VALUES ('sol-motor', 'obra-motor', 'Cliente Exemplo', 'Eunápolis', 'Galpão 20x40', 'em_elaboracao', 'solicitacao', 'diretor@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z');
  `);
  const env = {
    DB: { prepare: (sql: string) => new Preparado(db, sql) },
    ASSETS: { fetch: async () => new Response('asset') },
    ACCESS_TEAM_DOMAIN: 'teste.cloudflareaccess.com', ACCESS_AUD: 'teste',
    GOOGLE_CLIENT_ID: 'teste', GOOGLE_REDIRECT_URI: 'http://localhost/api/drive/callback',
    GOOGLE_CLIENT_SECRET: 'teste', ENC_KEY: btoa('01234567890123456789012345678901'),
    DEV_EMAIL: 'dev@exemplo.com', AMBIENTE_TESTE: '1', ARQUIVOS_SIMULADOS: '1',
  } as unknown as Env;
  return { env, db };
}

describe('motor de ponta a ponta + fronteira no servidor', () => {
  const { env } = bancoDeTeste();
  let tabelaId = '';
  let quantId = '';
  let calculoId = '';
  let revisaoId = '';

  const chamar = async (metodo: string, caminho: string, corpo?: unknown, atuarComo?: string) => {
    const headers: Record<string, string> = {};
    if (atuarComo) headers['X-Atuar-Como'] = atuarComo;
    let body: string | undefined;
    if (corpo !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(corpo); }
    const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, env);
    const texto = await r.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* binário */ }
    return { status: r.status, corpo: json, texto, tipo: r.headers.get('content-type') ?? '' };
  };

  beforeAll(async () => {
    const criada = await chamar('POST', '/api/v1/motor/tabelas',
      { nome: 'Padrão Eunápolis', regiao: 'Eunápolis', ano: 2026 }, 'engenheiro');
    expect(criada.status).toBe(201);
    tabelaId = criada.corpo.id;
    const precos = (criada.corpo.precos as any[]).map((p) => ({
      codigo: p.codigo, preco_min_centavos: 10_000,
      preco_max_centavos: 90_000, preco_padrao_centavos: 50_000,
    }));
    const salva = await chamar('PUT', `/api/v1/motor/tabelas/${tabelaId}/precos`, { precos }, 'engenheiro');
    expect(salva.status).toBe(201);
    expect(salva.corpo.versao).toBe(2);
    tabelaId = salva.corpo.id;

    const quant = await chamar('POST', '/api/v1/obras/obra-motor/motor/quantitativos', {
      origem: 'revit',
      quantitativos: {
        identificacao: { obraCodigo: 'TESTE-MOTOR', variante: 'Padrão', revisao: 'Rev. 00' },
        areas: { projecao_m2: 800, cobertura_m2: 840, piso_m2: 800 },
        comprimentos: { calha_m: 40 },
        volumes: { baldrame_m3: 12 },
        pecas: [{ tipo: 'pilar', descricao: 'Pilares', quantidade: 14, volume_m3: 8.4 }],
        tecnico: { vaosPorticos: [6.67, 6.67] },
      },
    }, 'engenheiro');
    expect(quant.status).toBe(201);
    quantId = quant.corpo.id;

    const variante = await chamar('POST', '/api/v1/obras/obra-motor/orcamento/variantes',
      { nome: 'Padrão' }, 'engenheiro');
    const revisao = await chamar('POST', `/api/v1/orcamento/variantes/${variante.corpo.id}/revisoes`,
      {}, 'engenheiro');
    revisaoId = revisao.corpo.id;

    const calculo = await chamar('POST', '/api/v1/obras/obra-motor/motor/calcular', {
      tabela_id: tabelaId, quantitativo_id: quantId, revisao_id: revisaoId,
      prazo_dias: 90, pagamento: '30/60/90', validade_dias: 15,
      itens_manuais: [{ descricao: 'Obras civis especiais', unidade: 'vb', quantidade: 1, preco: 50000 }],
    }, 'engenheiro');
    expect(calculo.status).toBe(201);
    expect(calculo.corpo.total_centavos).toBeGreaterThan(0);
    calculoId = calculo.corpo.id;
  });

  it('diretor e encarregado recebem 403 em toda rota do motor', async () => {
    for (const funcao of ['diretor', 'encarregado', 'vendedor', 'financeiro']) {
      expect((await chamar('GET', '/api/v1/motor/tabelas', undefined, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/motor/tabelas', { nome: 'X' }, funcao)).status).toBe(403);
      expect((await chamar('GET', `/api/v1/motor/tabelas/${tabelaId}`, undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/obras/obra-motor/motor/quantitativos', undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/obras/obra-motor/motor/orcamentos', undefined, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/obras/obra-motor/motor/calcular', {}, funcao)).status).toBe(403);
      expect((await chamar('GET', `/api/v1/motor/orcamentos/${calculoId}/planilha.xlsx`, undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', `/api/v1/motor/orcamentos/${calculoId}/planilha.pdf`, undefined, funcao)).status).toBe(403);
    }
  });

  it('exportação geral do diretor não traz tabelas do motor', async () => {
    const r = await chamar('GET', '/api/v1/exportacao', undefined, 'diretor');
    expect(r.status).toBe(200);
    const tabelas = Object.keys(r.corpo.tabelas);
    expect(tabelas.some((t) => t.startsWith('motor_'))).toBe(false);
    expect(r.texto).not.toContain('preco_padrao_centavos');
  });

  it('aplicar na revisão atravessa só o resumo público; diretor baixa planilha com valor', async () => {
    const aplicada = await chamar('POST', `/api/v1/motor/orcamentos/${calculoId}/aplicar-revisao`,
      { revisao_id: revisaoId }, 'engenheiro');
    expect(aplicada.status).toBe(200);
    expect(aplicada.corpo.resumo).toContain('ESTRUTURA GERAL');
    expect(aplicada.corpo.resumo).not.toMatch(/faixa|composi|margem/i);

    const orcamento = await chamar('GET', '/api/v1/obras/obra-motor/orcamento', undefined, 'diretor');
    const rev = orcamento.corpo.variantes[0].revisoes[0];
    expect(rev.valor_centavos).toBe(aplicada.corpo.total_centavos);
    expect(JSON.stringify(rev)).not.toMatch(/faixa|preco_padrao|motor_/i);

    const xlsx = await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-valor.xlsx`, undefined, 'diretor');
    expect(xlsx.status).toBe(200);
    expect(xlsx.tipo).toContain('spreadsheetml');
    expect(xlsx.texto).toContain('PLANILHA ORÇAMENTÁRIA');
    expect(xlsx.texto).not.toMatch(/faixa|composi|margem/i);
    const pdf = await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-valor.pdf`, undefined, 'diretor');
    expect(pdf.status).toBe(200);
    expect(pdf.texto.startsWith('%PDF-')).toBe(true);
    // Encarregado nem a planilha com valor baixa.
    expect((await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-valor.xlsx`, undefined, 'encarregado')).status).toBe(403);
  });
});

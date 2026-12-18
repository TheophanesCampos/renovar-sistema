import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Onda 4D — limpeza de código morto e dados escondidos expostos na UI', () => {
  const html = readFileSync('public/index.html', 'utf8');

  it('prototipo/index.html obsoleto foi removido do repositório', () => {
    expect(existsSync('../prototipo/index.html')).toBe(false);
  });

  it('catálogo de itens especiais expõe edição via PUT com Cancelar à esquerda e Salvar à direita', () => {
    expect(html).toContain('data-act="catalogo-editar"');
    expect(html).toContain("api('PUT','/api/v1/motor/itens-especiais/'+editId");
    const posCancelar = html.indexOf('data-act="catalogo-cancelar"');
    const posSalvar = html.indexOf('data-act="catalogo-criar">Adicionar ao cadastro');
    expect(posCancelar).toBeGreaterThan(0);
    expect(posSalvar).toBeGreaterThan(posCancelar);
  });

  it('página Orçamentos expõe histórico da biblioteca de textos e restauração', () => {
    expect(html).toContain("api('GET','/api/v1/motor/textos/historico')");
    expect(html).toContain('data-act="textos-versao-restaurar"');
    expect(html).toContain("api('POST','/api/v1/motor/textos/'+a.dataset.id+'/restaurar'");
  });

  it('lista expõe botão de cópia de segurança protegido por exportacao.ver', () => {
    expect(html).toContain("temPerm('exportacao.ver')");
    expect(html).toContain('data-act="exportar-backup"');
    expect(html).toContain("api('GET','/api/v1/exportacao')");
  });
});

import { describe, expect, it } from 'vitest';
import { atuarComo } from '../src/autenticacao';
import { linkWhatsApp, normalizarTelefone } from '../src/avisos';
import { exigeConfirmacaoHumana, resolverPermissoes } from '../src/permissoes';
import type { Usuario } from '../src/types';

const pessoa = (over: Partial<Usuario>): Usuario => ({
  email: 'a@b.com',
  nome: 'A',
  perfil: 'engenheiro',
  perfil_real: 'engenheiro',
  telefone: null,
  administrador: false,
  permissoes: resolverPermissoes('engenheiro'),
  atuando_como: null,
  ator_tipo: 'usuario',
  ...over,
});

describe('pacotes de permissões', () => {
  it('diretor não vê a planilha completa; engenheiro vê', () => {
    expect(resolverPermissoes('diretor')).not.toContain('orcamento.planilha_ver');
    expect(resolverPermissoes('engenheiro')).toContain('orcamento.planilha_ver');
  });
  it('encarregado não vê valores nem ficha, mas atualiza produção e montagem', () => {
    const p = resolverPermissoes('encarregado');
    expect(p).not.toContain('ficha.ver');
    expect(p).not.toContain('contrato.ver');
    expect(p).toContain('producao.atualizar');
    expect(p).toContain('montagem.atualizar');
  });
  it('ajuste por pessoa concede e retira sobre o pacote', () => {
    const p = resolverPermissoes('encarregado', [
      { permissao: 'ficha.ver', concedida: 1 },
      { permissao: 'montagem.atualizar', concedida: 0 },
    ]);
    expect(p).toContain('ficha.ver');
    expect(p).not.toContain('montagem.atualizar');
  });
  it('administrador ganha usuários e permissões em qualquer função', () => {
    const p = resolverPermissoes('engenheiro', [], true);
    expect(p).toContain('usuarios.administrar');
    expect(p).toContain('permissoes.administrar');
  });
  it('vendedor e financeiro nascem como base enxuta', () => {
    expect(resolverPermissoes('vendedor')).toContain('orcamento.solicitar');
    expect(resolverPermissoes('financeiro')).toContain('financeiro.ver');
    expect(resolverPermissoes('financeiro')).not.toContain('ficha.editar');
  });
});

describe('modo desenvolvedor', () => {
  const dev = pessoa({
    perfil: 'desenvolvedor',
    perfil_real: 'desenvolvedor',
    permissoes: resolverPermissoes('desenvolvedor'),
  });
  it('desenvolvedor atua como diretor e enxerga só o pacote do diretor', () => {
    const e = atuarComo(dev, 'diretor');
    expect(e?.atuando_como).toBe('diretor');
    expect(e?.perfil).toBe('diretor');
    expect(e?.permissoes).not.toContain('orcamento.planilha_ver');
    expect(e?.email).toBe(dev.email); // a identidade real continua a dele
  });
  it('diretor não atua como outro', () => {
    const diretor = pessoa({
      perfil: 'diretor',
      perfil_real: 'diretor',
      permissoes: resolverPermissoes('diretor', [], true),
      administrador: true,
    });
    expect(atuarComo(diretor, 'encarregado')).toBeNull();
  });
  it('função inválida não atua', () => {
    expect(atuarComo(dev, 'dono')).toBeNull();
    expect(atuarComo(dev, 42)).toBeNull();
  });
});

describe('agente de IA', () => {
  it('aprovação, contrato e exclusão pedem confirmação humana', () => {
    expect(exigeConfirmacaoHumana('orcamento.aprovar_interno')).toBe(true);
    expect(exigeConfirmacaoHumana('contrato.aprovar')).toBe(true);
    expect(exigeConfirmacaoHumana('ficha.excluir')).toBe(true);
    expect(exigeConfirmacaoHumana('ficha.editar')).toBe(false);
  });
});

describe('botão de WhatsApp', () => {
  it('normaliza telefone brasileiro e recusa lixo', () => {
    expect(normalizarTelefone('(73) 99999-0000')).toBe('5573999990000');
    expect(normalizarTelefone('5573999990000')).toBe('5573999990000');
    expect(normalizarTelefone('123')).toBeNull();
    expect(normalizarTelefone(null)).toBeNull();
  });
  it('link abre a conversa certa com mensagem e link da pendência', () => {
    const url = linkWhatsApp('5573999990000', 'Ficha enviada', 'A ficha 2026-002 foi enviada.', '/#f/abc', 'https://renovar.camposeng.com.br');
    expect(url.startsWith('https://wa.me/5573999990000?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('https://renovar.camposeng.com.br/#f/abc');
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Onda 4C — [O-01, R-05] CSS consolidado e helpers em public/js/utils.js', () => {
  const html = readFileSync('public/index.html', 'utf8');
  const css = readFileSync('public/css/app.css', 'utf8');
  const utilsSrc = readFileSync('public/js/utils.js', 'utf8');
  const headers = readFileSync('public/_headers', 'utf8');

  it('index.html referencia /css/app.css e /js/utils.js sem <style> inline monolítico', () => {
    expect(html).toContain('<link rel="stylesheet" href="/css/app.css">');
    expect(html).toContain('<script src="/js/utils.js"></script>');
    expect(html).not.toContain('<style>');
  });

  it('app.css remove dark mode quebrado e regras órfãs da Seção 9.2', () => {
    expect(css).not.toContain('prefers-color-scheme:dark');
    expect(css).not.toContain('data-theme="dark"');
    expect(css).not.toContain('.pl-selbox{');
    expect(css).not.toContain('textarea.json{');
    expect(css).toContain('--accent:#B8121B');
  });

  it('_headers declara Content-Type explícito para /css/*.css e /js/*.js', () => {
    expect(headers).toContain('/css/*.css');
    expect(headers).toContain('/js/*.js');
  });

  it('utils.js tem sintaxe válida e expõe esc, brl e baixarBlob corretamente', () => {
    const fakeWin: Record<string, any> = {};
    const fn = new Function('window', utilsSrc);
    fn(fakeWin);
    expect(typeof fakeWin.esc).toBe('function');
    expect(typeof fakeWin.brl).toBe('function');
    expect(typeof fakeWin.baixarBlob).toBe('function');
    expect(fakeWin.esc('<script>"&\'')).toBe('&lt;script&gt;&quot;&amp;&#39;');
    expect(fakeWin.brl(null)).toBe('—');
    expect(fakeWin.brl(123456)).toContain('1.234,56');
  });

  it('downloads em index.html reutilizam baixarBlob em vez de duplicar createObjectURL', () => {
    expect(html).toContain('baixarBlob(');
    const usosCreate = html.match(/URL\.createObjectURL/g) ?? [];
    // Apenas abrirImpressa() cria Blob URL para window.open
    expect(usosCreate).toHaveLength(1);
  });
});

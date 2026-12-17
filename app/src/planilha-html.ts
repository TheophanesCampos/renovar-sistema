// Prévia imprimível em HTML da planilha do orçamento (cliente):
// responsiva no celular (sem rolagem lateral) e impressão A4 pelo navegador.
import { brl, ROTULO_UNIDADE, type ItemCalculado } from './motor-calculo';
import {
  blocoFinal,
  CABECALHO_EMPRESA,
  CONTRATADO,
  dataBR,
  dataExtenso,
  descricaoItem,
  localDaObra,
  numBR,
  responsavelRotulo,
  secoesDe,
  specsDe,
  tituloSecao,
  validadeDataBR,
  valorPorExtenso,
  type CabecalhoPlanilha,
} from './planilha-comum';

const escHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Mesma planilha impressa em HTML: prévia responsiva no celular (sem
 * rolagem lateral) e impressão A4 pelo navegador. Logo oficial exata
 * servida de /logo/renovar-logo-light.svg. Sem indicadores internos,
 * sem transporte/montagem separados e sem a mensagem do frete.
 */
export function gerarPlanilhaImpressaHtml(cab: CabecalhoPlanilha, itens: ItemCalculado[]): string {
  const secoes = secoesDe(itens);
  const totalCentavos = itens.reduce((s, i) => s + i.total_centavos, 0);
  const contato = [cab.documentoRotulo, cab.telefone, cab.email]
    .map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  const specs = specsDe(cab);
  const grupos: { titulo: string; linhas: { numero: string; texto: string }[] }[] = [];
  for (const l of blocoFinal(cab)) {
    if (l.titulo) grupos.push({ titulo: l.texto.replace(/:$/, ''), linhas: [] });
    else if (grupos.length) grupos[grupos.length - 1].linhas.push(l);
  }
  const linhasTabela = secoes.map((secao, si) => `
    <tr class="section-row"><td colspan="5"><span class="sec-n">${si + 1}</span><span class="sec-t">${escHtml(tituloSecao(secao.nome))}</span></td>
      <td class="r num">${escHtml(brl(secao.totalCentavos).replace('R$ ', ''))}</td></tr>
    ${secao.itens.map((item, ii) => {
      const d = descricaoItem(item);
      return `<tr class="item"><td class="idx">${si + 1}.${ii + 1}</td>
        <td class="desc">${escHtml(d.titulo)}${d.detalhe ? `<small>${escHtml(d.detalhe)}</small>` : ''}</td>
        <td class="qtd r num">${numBR(item.quantidade)}</td><td class="un c">${escHtml(ROTULO_UNIDADE[item.unidade])}</td>
        <td class="unit r num">${escHtml(brl(item.preco_unit_centavos).replace('R$ ', ''))}</td>
        <td class="meta num">${numBR(item.quantidade)} ${escHtml(ROTULO_UNIDADE[item.unidade])} × ${escHtml(brl(item.preco_unit_centavos))}</td>
        <td class="total r num">${escHtml(brl(item.total_centavos).replace('R$ ', ''))}</td></tr>`;
    }).join('')}`).join('');
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light">
<title>Orçamento ${escHtml(cab.codigoObra ?? '')} · ${escHtml(cab.revisaoRotulo)} · Renovar</title>
<style>
:root{--ink:#1c2128;--ink2:#454e5a;--muted:#78828f;--bg:#dfe3e9;--line:#d7dde5;--soft:#e8ecf1;--dark:#20262f;--red:#c8102e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14.5px;line-height:1.45}
.num{font-variant-numeric:tabular-nums;white-space:nowrap}
.bar{position:sticky;top:0;z-index:5;background:var(--dark);color:#e8ecf1}
.bar .in{max-width:900px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.bar b{font-size:14px}.bar small{display:block;color:#aeb8c4;font-weight:400}
.bar button{margin-left:auto;border:0;background:#fff;color:var(--dark);font:inherit;font-weight:700;border-radius:8px;padding:9px 18px;min-height:40px;cursor:pointer}
.stage{padding:26px 14px 44px}.wrap{container-type:inline-size;max-width:820px;margin:0 auto}
.sheet{background:#fff;border-radius:4px;box-shadow:0 10px 34px rgba(28,33,40,.22);padding:44px 48px 36px}
.company{display:flex;align-items:flex-start;gap:18px;flex-wrap:wrap}
.logo{display:flex;flex-direction:column;align-items:center;gap:3px}
.logo img{display:block;width:205px;height:auto}
.logo .tag{color:var(--muted);font-size:11.5px;letter-spacing:.34em;text-transform:uppercase;font-weight:600;text-indent:.34em}
.meta{margin-left:auto;text-align:right;font-size:13px;color:var(--ink2)}
.meta .doc{font-weight:800;font-size:19px;color:var(--ink)}
.meta .empresa{color:var(--muted);font-size:11.5px;margin-top:6px}
.rule{height:3px;background:var(--dark);margin:20px 0 0;position:relative}
.rule::after{content:"";position:absolute;left:0;top:0;height:3px;width:120px;background:var(--red)}
.parties{display:grid;grid-template-columns:1fr 1fr;margin-top:22px;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.party{padding:16px 18px}.party:first-child{border-right:1px solid var(--soft)}
.party h3{margin:0 0 8px;font-size:11.5px;letter-spacing:.09em;text-transform:uppercase;color:var(--muted)}
.party .who{font-weight:700;font-size:17px}.party .ln{color:var(--ink2);font-size:13.5px;margin-top:2px}
.specs{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));margin-top:14px;background:#f5f7fa;border:1px solid var(--soft);border-radius:8px;overflow:hidden}
.spec{padding:12px 14px;border-right:1px solid var(--soft)}.spec:last-child{border-right:0}
.spec .k{font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
.spec .v{font-weight:700;font-size:16.5px;margin-top:2px}
h2.titulo{font-size:19px;margin:26px 0 12px}
table{width:100%;border-collapse:collapse}
thead th{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);text-align:left;padding:8px 10px;border-bottom:2px solid var(--dark)}
th.r,td.r{text-align:right}th.c,td.c{text-align:center}
tbody td{padding:9px 10px;border-bottom:1px solid var(--soft);vertical-align:top}
tr.section-row td{background:var(--dark);color:#fff;padding:9px 10px;border-bottom:0}
.sec-n{display:inline-block;background:rgba(255,255,255,.16);border-radius:5px;padding:1px 7px;font-size:12.5px;font-weight:600;margin-right:9px}
.sec-t{font-weight:700;letter-spacing:.04em;text-transform:uppercase;font-size:13.5px}
td.idx{color:var(--muted);font-size:12.5px;width:44px}
td.desc{font-weight:600}td.desc small{display:block;font-weight:400;color:var(--muted);font-size:12.5px;margin-top:1px}
td.qtd,td.un,td.unit{font-size:13px;color:var(--ink2)}
td.total{font-weight:600}td.meta{display:none}
.summary{display:grid;grid-template-columns:1fr 320px;gap:22px;margin-top:22px;align-items:start}
.summary h3,.terms h3{margin:0 0 10px;font-size:15px}
.sum-line{display:flex;justify-content:space-between;gap:14px;padding:6px 0;border-bottom:1px solid var(--soft);color:var(--ink2)}
.sum-line .num{color:var(--ink);font-weight:600}
.grand{background:var(--dark);color:#fff;border-radius:10px;padding:18px 20px}
.grand .k{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#aeb8c4}
.grand .v{font-weight:800;font-size:30px;margin-top:4px;white-space:nowrap}
.grand .words{color:#c3cad4;font-size:12.5px;margin-top:6px}
.terms{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:28px}
.terms ul{margin:0;padding-left:18px;color:var(--ink2)}.terms li{margin:4px 0}
.place-date{margin-top:34px;color:var(--ink2)}
.signs{display:grid;grid-template-columns:1fr 1fr;gap:44px;margin-top:44px}
.sign .line{border-top:1.5px solid var(--ink);padding-top:8px}
.sign .who{font-weight:700}.sign .role{color:var(--muted);font-size:13px}
.foot{margin-top:26px;padding-top:14px;border-top:1px solid var(--soft);display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;color:var(--muted);font-size:12px}
@container (max-width:620px){
.sheet{padding:26px 18px 24px;border-radius:10px}.logo img{width:180px}
.meta{margin-left:0;text-align:left;width:100%}
.parties{grid-template-columns:1fr}.party:first-child{border-right:0;border-bottom:1px solid var(--soft)}
.specs{grid-template-columns:repeat(2,1fr)}.spec{border-bottom:1px solid var(--soft)}
thead{display:none}table,tbody,tr,td{display:block;width:100%}
tr.item{display:grid;grid-template-columns:36px 1fr auto;grid-template-areas:"idx desc total" "idx meta meta";padding:10px 2px;border-bottom:1px solid var(--soft);column-gap:6px}
tr.item td{border-bottom:0;padding:0}td.idx{grid-area:idx;padding-top:2px;width:auto}
td.desc{grid-area:desc}td.total{grid-area:total;text-align:right}
td.meta{display:block;grid-area:meta;color:var(--muted);font-size:12.5px;margin-top:3px}
td.qtd,td.un,td.unit{display:none}
tr.section-row{display:flex;align-items:center;justify-content:space-between;border-radius:7px;margin-top:14px;background:var(--dark)}
tr.section-row td{border-bottom:0;width:auto}
.summary{grid-template-columns:1fr}.grand .v{font-size:26px}
.terms{grid-template-columns:1fr;gap:20px}.signs{grid-template-columns:1fr;gap:36px}
}
@page{size:A4;margin:14mm 12mm}
@media print{body{background:#fff}.bar{display:none}.stage{padding:0}.wrap{max-width:none}
.sheet{box-shadow:none;border-radius:0;padding:0}
tr.section-row,tr.item,.grand{break-inside:avoid}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
</style></head><body>
<div class="bar"><div class="in"><div><b>Planilha do orçamento — como vai impressa</b>
<small>Orçamento ${escHtml(cab.codigoObra ?? '')} · ${escHtml(cab.revisaoRotulo)}</small></div>
<button type="button" onclick="window.print()">Imprimir</button></div></div>
<div class="stage"><div class="wrap"><article class="sheet" aria-label="Orçamento impresso">
<header class="company">
<div class="logo"><img src="/logo/renovar-logo-light.svg" alt="Renovar Pré-moldados"><div class="tag">Pré-moldados</div></div>
<div class="meta"><div class="doc">Orçamento ${escHtml(cab.codigoObra ?? '')}</div>
<div>${escHtml(cab.revisaoRotulo.replace('Rev.', 'Revisão'))} · ${dataBR(cab.dataEmissao)}</div>
<div>Válido até <b>${validadeDataBR(cab)}</b></div>
<div class="empresa">${CABECALHO_EMPRESA.map(escHtml).join('<br>')}</div></div>
</header><div class="rule"></div>
<section class="parties">
<div class="party"><h3>Cliente</h3><div class="who">${escHtml(cab.cliente)}</div>
${contato ? `<div class="ln">${escHtml(contato)}</div>` : ''}
<div class="ln">Contratado: ${escHtml(CONTRATADO)}</div></div>
<div class="party"><h3>Obra</h3><div class="who">Galpão pré-moldado</div>
<div class="ln">Local: ${escHtml(localDaObra(cab))}</div>
<div class="ln">Variante: ${escHtml(cab.variante)}</div></div>
</section>
${specs.length ? `<section class="specs" aria-label="Dados do galpão">${specs.map((s) =>
  `<div class="spec"><div class="k">${escHtml(s.rotulo)}</div><div class="v">${escHtml(s.valor)}</div></div>`).join('')}</section>` : ''}
<h2 class="titulo">Planilha do orçamento</h2>
<table><thead><tr><th>Item</th><th>Descrição</th><th class="r">Qtd</th><th class="c">Un</th>
<th class="r">Preço un. R$</th><th class="r">Total R$</th></tr></thead>
<tbody>${linhasTabela}</tbody></table>
<section class="summary"><div><h3>Resumo dos valores</h3>
${secoes.map((secao, i) => `<div class="sum-line"><span>${i + 1} · ${escHtml(tituloSecao(secao.nome))}</span><span class="num">${escHtml(brl(secao.totalCentavos))}</span></div>`).join('')}
</div><div class="grand"><div class="k">Total do orçamento</div>
<div class="v">${escHtml(brl(totalCentavos))}</div>
<div class="words">${escHtml(valorPorExtenso(totalCentavos))}</div></div></section>
<section class="terms">${grupos.map((g) => `<div><h3>${escHtml(g.titulo)}</h3><ul>${
  g.linhas.map((l) => `<li>${escHtml(l.texto)}</li>`).join('')}</ul></div>`).join('')}</section>
<p class="place-date">${escHtml(dataExtenso(cab.dataEmissao))}</p>
<section class="signs">
<div class="sign"><div class="line"><div class="who">Renovar Pré-moldados</div>
<div class="role">${escHtml(responsavelRotulo(cab))}</div></div></div>
<div class="sign"><div class="line"><div class="who">${escHtml(cab.cliente)}</div>
<div class="role">Aceite do cliente · assinatura e data</div></div></div>
</section>
<footer class="foot"><span>Renovar Pré-moldados · Eunápolis/BA</span>
<span>Orçamento ${escHtml(cab.codigoObra ?? '')} · ${escHtml(cab.revisaoRotulo)}</span></footer>
</article></div></div></body></html>`;
}

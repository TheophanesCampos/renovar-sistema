// Helpers compartilhados do frontend (Onda 4C [R-05]):
// formatação, escape HTML e download de Blob sem vazamento de ObjectURL.
(function (g) {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function brl(centavos) {
    if (centavos == null || !Number.isFinite(Number(centavos))) return '—';
    return 'R$ ' + (Number(centavos) / 100).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function baixarBlob(blob, nomeArquivo) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = nomeArquivo;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  g.RenovarUtils = { esc: esc, brl: brl, baixarBlob: baixarBlob };
  g.esc = esc;
  g.brl = brl;
  g.baixarBlob = baixarBlob;
})(window);

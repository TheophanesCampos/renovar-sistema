// Fachada da planilha impressa do orçamento (cliente), modularizada na
// Onda 4B [O-02, R-01]: mantém todas as exportações públicas compatíveis
// enquanto delega para planilha-comum, planilha-xlsx, planilha-pdf e
// planilha-html.
export {
  nomeArquivoPlanilha,
  sanitizarNomeArquivo,
  semMensagemFrete,
  valorPorExtenso,
  type CabecalhoPlanilha,
} from './planilha-comum';
export { gerarPlanilhaValorXlsx } from './planilha-xlsx';
export { gerarPlanilhaValorPdf } from './planilha-pdf';
export { gerarPlanilhaImpressaHtml } from './planilha-html';

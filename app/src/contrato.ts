// Contrato solicitação ↔ plugin Revit (docs/contrato-solicitacao-plugin.md,
// schema/solicitacao.schema.json, versão 1.1). Monta o JSON de exportação a
// partir da ficha salva, sem redigitação. Valores técnicos que a ficha não
// traz são derivados/padrão e marcados em tecnico.origemValores.
import { Hono } from "hono";
import type { Env, Usuario } from "./types";
import { carregarFicha, dadosDaFicha, solicitacaoDaFicha } from "./obra-base";
import { gerarResumoPdf } from "./resumo-pdf";

export const VERSAO_CONTRATO = "1.1";

type Obj = Record<string, unknown>;
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : (v as number);
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

// Vãos iguais mirando módulo de até 7,20 m (soma = comprimento, 2 casas).
export function vaosDerivados(comprimento: number): number[] {
  if (!(comprimento > 0)) return [];
  const n = Math.max(1, Math.ceil(comprimento / 7.2));
  const base = Math.round((comprimento / n) * 100) / 100;
  const vaos = Array.from({ length: n }, () => base);
  const soma = vaos.reduce((a, b) => a + b, 0);
  vaos[n - 1] = Math.round((vaos[n - 1] + (comprimento - soma)) * 100) / 100;
  return vaos;
}

export function montarExportacao(
  ficha: { id: string; codigo: string; dados: Obj },
  solicitacao: { id: string; status: string } | null,
  varianteRevisao: { variante: { id: string; nome: string } | null; revisao: { id: string; numero: number } | null },
  agora: Date = new Date(),
): Obj {
  const d = ficha.dados;
  const cliente = (d.cliente ?? {}) as Obj;
  const obra = (d.obra ?? {}) as Obj;
  const galpao = (d.galpao ?? {}) as Obj;
  const telhado = (galpao.telhado ?? {}) as Obj;
  const adicionais = (d.adicionais ?? {}) as Obj;
  const piso = (d.piso ?? {}) as Obj;
  const baldrame = (d.baldrame ?? {}) as Obj;
  const marquise = (d.marquise ?? {}) as Obj;
  const anexo = (d.anexo ?? {}) as Obj;
  const mezanino = (d.mezanino ?? {}) as Obj;
  const ladosBrutos = (d.lados ?? {}) as Obj;
  const tecnicoFicha = (d.tecnico ?? {}) as Obj;

  const largura = num(galpao.largura) ?? 0;
  const comprimento = num(galpao.comprimento) ?? 0;
  const peDireito = num(galpao.peDireito) ?? 0;
  const aguas = num(telhado.aguas) === 1 ? 1 : 2;
  const inclinacao = num(telhado.inclinacaoPct) ?? num(tecnicoFicha.inclinacaoPct) ?? 20;

  const lado = (nome: string): Obj => {
    const l = (ladosBrutos[nome] ?? {}) as Obj;
    const telha = l.telha && typeof l.telha === "object" ? (l.telha as Obj) : null;
    return {
      divisa: typeof l.divisa === "boolean" ? l.divisa : null,
      alvenaria: txt(l.alvenaria),
      telha: telha ? { tipo: txt(telha.tipo), de: num(telha.de), ate: num(telha.ate) } : null,
      portoes: Array.isArray(l.portoes)
        ? (l.portoes as Obj[]).map((p) => ({
            qtd: Math.max(1, Math.round(num(p.qtd) ?? 1)),
            largura: num(p.largura) ?? 0,
            altura: num(p.altura) ?? 0,
            posicao: num(p.posicao),
          }))
        : [],
      beiral: num(l.beiral) ?? 0,
      marquise: num(l.marquise) ?? 0,
      platibanda: l.platibanda === true,
      calha: l.calha === true,
    };
  };
  const lados = { frente: lado("frente"), fundo: lado("fundo"), esquerda: lado("esquerda"), direita: lado("direita") };

  const temPiso = adicionais.piso === true || piso.tem === true;
  const temBaldrame = adicionais.baldrame === true || baldrame.tem === true;
  const temMarquise = adicionais.marquise === true || marquise.tem === true ||
    ["frente", "fundo", "esquerda", "direita"].some((n) => (lados[n as keyof typeof lados].marquise as number) > 0);
  const temAnexo = adicionais.anexo === true || anexo.tem === true;
  const tipoMezanino = adicionais.mezanino === true || mezanino.tipo === "total" || mezanino.tipo === "parcial"
    ? (mezanino.tipo === "total" ? "total" : "parcial")
    : "nao";

  const caimentoBruto = txt(telhado.caimentoUmaAgua) ?? txt(tecnicoFicha.caimentoUmaAgua);
  const caimentoUmaAgua = aguas === 1 && (caimentoBruto === "esquerda_para_direita" || caimentoBruto === "direita_para_esquerda")
    ? caimentoBruto : null;
  const afastBrutos = (obra.afastamentos ?? {}) as Obj;
  const afastamentos = {
    frente: num(afastBrutos.frente), fundo: num(afastBrutos.fundo),
    esquerda: num(afastBrutos.esquerda), direita: num(afastBrutos.direita),
  };
  const secao = (v: unknown): Obj => {
    const o = (v ?? {}) as Obj;
    return { largura: num(o.largura), profundidade: num(o.profundidade) };
  };
  const secoesBrutas = (tecnicoFicha.secoesPilares ?? {}) as Obj;
  const fundBruta = (tecnicoFicha.fundacao ?? {}) as Obj;
  const soloBruto = (fundBruta.solo ?? {}) as Obj;
  const sapataBruta = (fundBruta.sapata ?? {}) as Obj;
  const vaosFicha = Array.isArray(tecnicoFicha.vaosPorticos)
    ? (tecnicoFicha.vaosPorticos as unknown[]).map(num).filter((v): v is number => v !== null && v > 0)
    : [];
  const vaos = vaosFicha.length ? vaosFicha : vaosDerivados(comprimento);

  return {
    versao: VERSAO_CONTRATO,
    unidades: "m",
    geradoEm: agora.toISOString(),
    identificacao: {
      obraCodigo: ficha.codigo,
      fichaId: ficha.id,
      solicitacaoId: solicitacao?.id ?? null,
      solicitacaoStatus: solicitacao?.status ?? null,
      variante: varianteRevisao.variante,
      revisao: varianteRevisao.revisao
        ? { ...varianteRevisao.revisao, rotulo: `Rev. ${String(varianteRevisao.revisao.numero).padStart(2, "0")}` }
        : null,
    },
    // Documento (CPF/CNPJ), e-mail e tipo de pessoa NÃO vão para o plugin:
    // o anteprojeto não precisa de dado sensível do contratante.
    cliente: {
      nome: txt(cliente.nome) ?? "",
      telefone: txt(cliente.telefone),
      contato: txt(cliente.contato),
    },
    obra: {
      cidade: txt(obra.cidade),
      uf: txt(obra.uf),
      endereco: txt(obra.endereco),
      lat: num(obra.lat),
      lng: num(obra.lng),
      localizacao: txt(obra.localizacao),
      distanciaKm: num(obra.distanciaKm),
      terrenoLargura: num(obra.terrenoLargura),
      terrenoComprimento: num(obra.terrenoComprimento),
      afastamentos,
      prazoDesejadoDias: num(obra.prazoDesejadoDias),
    },
    galpao: {
      uso: txt(galpao.uso),
      largura,
      comprimento,
      peDireito,
      pavimentos: num(galpao.pavimentos) ? Math.round(num(galpao.pavimentos) as number) : 1,
      vaoLivreDesejado: num(galpao.vaoLivreDesejado),
      telhado: {
        aguas,
        caimentoUmaAgua,
        inclinacaoPct: inclinacao,
        cobertura: typeof telhado.cobertura === "boolean" ? telhado.cobertura : null,
        telha: txt(telhado.telha),
      },
    },
    adicionais: {
      piso: { tem: temPiso, trafego: temPiso ? txt(piso.trafego) : null },
      baldrame: {
        tem: temBaldrame,
        onde: temBaldrame ? txt(baldrame.onde) : null,
        nivel: temBaldrame ? txt(baldrame.nivel) : null,
      },
      marquise: {
        tem: temMarquise,
        projecao: temMarquise ? num(marquise.projecao) : null,
        alturaLivre: temMarquise ? num(marquise.alturaLivre) : null,
        lados: temMarquise
          ? ["frente", "fundo", "esquerda", "direita"].filter(
              (n) => (lados[n as keyof typeof lados].marquise as number) > 0 || marquise.lado === n,
            )
          : [],
      },
      anexo: {
        tem: temAnexo,
        uso: temAnexo ? txt(anexo.uso) : null,
        largura: temAnexo ? num(anexo.largura) : null,
        comprimento: temAnexo ? num(anexo.comprimento) : null,
        peDireito: temAnexo ? num(anexo.peDireito) : null,
        lado: temAnexo ? txt(anexo.lado) : null,
      },
      mezanino: {
        tipo: tipoMezanino,
        de: tipoMezanino === "parcial" ? num(mezanino.de) : null,
        ate: tipoMezanino === "parcial" ? num(mezanino.ate) : null,
        escada: tipoMezanino !== "nao" && (mezanino.escada === true || d.escada === true),
        esperaLaje: tipoMezanino !== "nao" && (mezanino.esperaLaje === true || d.esperaLaje === true),
      },
    },
    lados,
    captacaoAgua: typeof d.captacaoAgua === "boolean" ? d.captacaoAgua : null,
    tecnico: {
      vaosPorticos: vaos,
      profundidadeBasePilar: num(tecnicoFicha.profundidadeBasePilar) ?? 1.75,
      cobertura: {
        aguas,
        caimentoUmaAgua,
        inclinacaoPct: inclinacao,
        telha: txt(telhado.telha),
        espacamentoMaxTercas: num(tecnicoFicha.espacamentoMaxTercas) ?? 1.85,
      },
      frente: { apoio: txt(tecnicoFicha.apoioFrente) ?? "tesoura" },
      fundo: { apoio: txt(tecnicoFicha.apoioFundo) ?? "tesoura" },
      oitao: {
        pilaresIntermediarios: num(tecnicoFicha.pilaresIntermediarios) ?? 1,
        recuoViga: num(tecnicoFicha.recuoViga) ?? 0.15,
      },
      secoesPilares: {
        lateral: secao(secoesBrutas.lateral),
        oitao: secao(secoesBrutas.oitao),
        intermediario: secao(secoesBrutas.intermediario),
      },
      fundacao: {
        tipo: txt(fundBruta.tipo),
        solo: {
          tipo: txt(soloBruto.tipo),
          descricao: txt(soloBruto.descricao),
          resistenciaAdmissivelKpa: num(soloBruto.resistenciaAdmissivelKpa),
          nivelAguaProfundidade: num(soloBruto.nivelAguaProfundidade),
        },
        sapata: {
          largura: num(sapataBruta.largura),
          comprimento: num(sapataBruta.comprimento),
          altura: num(sapataBruta.altura),
        },
        caliceAltura: num(fundBruta.caliceAltura),
      },
      platibanda: ["frente", "fundo", "esquerda", "direita"].some(
        (n) => lados[n as keyof typeof lados].platibanda === true,
      ),
      origemValores: vaosFicha.length ? "ficha" : "derivado",
      observacoes: txt(tecnicoFicha.observacoes),
    },
    observacoes: txt(d.observacoes) ?? "",
  };
}

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };
export const contrato = new Hono<Ctx>();

// GET /obras/:fichaId/exportar-json — JSON do contrato (plugin Revit).
// Permissão ficha.ver: encarregado não baixa (traz dados do cliente/valores
// de contexto); diretor e engenheiro sim.
contrato.get("/obras/:fichaId/exportar-json", async (c) => {
  const u = c.get("usuario");
  if (!u.permissoes.includes("ficha.ver")) return c.json({ erro: "sem permissão" }, 403);
  const ficha = await carregarFicha(c.env, c.req.param("fichaId"));
  if (!ficha) return c.json({ erro: "obra não encontrada" }, 404);
  const solicitacao = await solicitacaoDaFicha(c.env, ficha.id);
  let variante: { id: string; nome: string } | null = null;
  let revisao: { id: string; numero: number } | null = null;
  if (solicitacao) {
    const r = await c.env.DB.prepare(
      `SELECT r.id AS revisao_id, r.numero, v.id AS variante_id, v.nome
       FROM orcamento_revisoes r JOIN orcamento_variantes v ON v.id = r.variante_id
       WHERE v.solicitacao_id = ? AND r.status != 'rascunho'
       ORDER BY r.publicada_em DESC LIMIT 1`,
    ).bind(solicitacao.id).first<{ revisao_id: string; numero: number; variante_id: string; nome: string }>();
    if (r) {
      variante = { id: r.variante_id, nome: r.nome };
      revisao = { id: r.revisao_id, numero: r.numero };
    }
  }
  const corpo = montarExportacao(
    { id: ficha.id, codigo: ficha.codigo ?? ficha.id, dados: dadosDaFicha(ficha) },
    solicitacao,
    { variante, revisao },
  );
  return new Response(JSON.stringify(corpo, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="solicitacao-${ficha.codigo ?? ficha.id}.json"`,
    },
  });
});


// GET /obras/:fichaId/resumo.pdf — resumo da solicitação em PDF com
// esquema do galpão (planta e corte). Mesma permissão do JSON.
contrato.get("/obras/:fichaId/resumo.pdf", async (c) => {
  const u = c.get("usuario");
  if (!u.permissoes.includes("ficha.ver")) return c.json({ erro: "sem permissão" }, 403);
  const ficha = await carregarFicha(c.env, c.req.param("fichaId"));
  if (!ficha) return c.json({ erro: "obra não encontrada" }, 404);
  const pdf = gerarResumoPdf({ codigo: ficha.codigo, dados: dadosDaFicha(ficha) });
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="resumo-${ficha.codigo ?? ficha.id}.pdf"`,
    },
  });
});

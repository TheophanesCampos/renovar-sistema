-- Ajuste de modelo (retorno de Theophanes em 2026-12-16): não são dois
-- cadastros. Preencher e enviar a ficha É a solicitação de orçamento: o envio
-- gera a pendência (solicitacoes_orcamento.ficha_id) para o engenheiro dar
-- ciência. Padrão análogo nas telas futuras: preencher o formulário da etapa
-- gera a pendência correspondente.
-- Obra já em andamento entra pela ficha com origem 'cadastro_manual' e etapa
-- atual; enviar essa ficha NÃO gera solicitação (etapas anteriores sem
-- registro, histórico a partir do cadastro).

ALTER TABLE fichas ADD COLUMN origem TEXT NOT NULL DEFAULT 'solicitacao'
  CHECK (origem IN ('solicitacao', 'cadastro_manual'));
ALTER TABLE fichas ADD COLUMN etapa_atual TEXT;
ALTER TABLE fichas ADD COLUMN nota_origem TEXT;
ALTER TABLE fichas ADD COLUMN prazo_desejado TEXT; -- data AAAA-MM-DD do orçamento

-- Uma ficha gera no máximo uma solicitação: reenvio/repetição não duplica.
CREATE UNIQUE INDEX solicitacoes_uma_por_ficha
  ON solicitacoes_orcamento (ficha_id)
  WHERE ficha_id IS NOT NULL AND origem = 'solicitacao';

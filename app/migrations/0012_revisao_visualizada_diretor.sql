-- Excluir publicação só enquanto o diretor ainda não visualizou
-- (decisão de Theophanes, 17/12/2026). A visualização é registrada
-- quando o diretor abre o orçamento publicado ou baixa a planilha
-- com valor. Revisões já publicadas antes deste registro são
-- marcadas como visualizadas na data da publicação: sem prova de
-- que o diretor não viu, a exclusão fica bloqueada e o caminho é
-- publicar uma revisão nova.
ALTER TABLE orcamento_revisoes ADD COLUMN visualizada_diretor_em TEXT;
ALTER TABLE orcamento_revisoes ADD COLUMN visualizada_diretor_por TEXT;

UPDATE orcamento_revisoes
   SET visualizada_diretor_em = COALESCE(publicada_em, atualizado_em),
       visualizada_diretor_por = 'registro anterior à 0012'
 WHERE status <> 'rascunho'
   AND visualizada_diretor_em IS NULL;

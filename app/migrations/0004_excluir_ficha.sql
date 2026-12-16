-- Exclusão lógica: a ficha some do sistema, mas a linha e a pasta do Drive continuam.
ALTER TABLE fichas ADD COLUMN excluida_em TEXT;
ALTER TABLE fichas ADD COLUMN excluida_por TEXT;

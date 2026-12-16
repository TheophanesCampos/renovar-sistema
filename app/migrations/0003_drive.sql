-- Conta do Google do engenheiro autorizada para o Drive (uma linha só).
-- O refresh token fica cifrado (AES-GCM) com a chave ENC_KEY, que é um segredo do Worker.
CREATE TABLE drive_config (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  refresh_token TEXT NOT NULL,
  conta         TEXT,
  atualizado_em TEXT NOT NULL
);

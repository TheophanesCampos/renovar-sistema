# Próximos passos

Estado em 2026-12-16: app no ar, login funcionando, fichas salvas no banco, número AAAA-NNN ao enviar, Drive implementado e conta do engenheiro autorizada. **O teste de ponta a ponta do Drive (enviar uma ficha e ver a pasta) ainda não foi confirmado pelo diretor.** Plano do fluxo completo aprovado (rodadas 1 e 2) em [plano-fluxo-completo.md](plano-fluxo-completo.md); etapas nas issues #1 (E0) a #7 (E6). A E0 está implementada na branch `e0-fundacao`, aguardando revisão, merge e deploy aprovados por Theophanes.

## Imediato
- [ ] Testar o envio: ficha de teste cria `Renovar-Sistema/2026-001 Cliente - Cidade` com `Comercial`, `Tecnico` e `ficha.json`.
- [ ] Depois do teste: apagar a ficha de teste e zerar o contador de 2026 (`contadores`), para a primeira obra real ser a 001.
- [ ] Cadastrar e-mail e telefone do diretor: política do Cloudflare Access (app `renovar`) e tabela `usuarios` (perfil `diretor`).
- [ ] Opcional: aumentar o tempo de sessão global em Zero Trust > Settings > Authentication.
- [ ] Apagar o token de API da Cloudflare quando a fase terminar (vence em 2026-12-22). Fica no arquivo `.renovar-cf-token`, na pasta do usuário, fora do repositório.

## Fluxo da obra e documentos (decidido em 2026-12-16)
- A solicitação nasce de duas formas: o Ivanildo (dono da empresa) envia ou o engenheiro cria. Os dois veem **todas** as fichas e podem editá-las.
- Depois da solicitação, o engenheiro cria o orçamento, que aparece na pasta do cliente dentro do sistema.
- Todos os documentos entram **pelo sistema**, não direto no Drive. Motivo: com `drive.file` o app só enxerga o que ele mesmo criou. O dono não precisa de acesso ao Drive: baixa pelo sistema, e o servidor confere o perfil.
- Pastas da obra: `Cliente` (ficha.json e arquivos do cliente), `Arquitetonico`, `Comercial` (orçamento, contrato), `Tecnico/Montagem` e `Tecnico/Fabricacao`. Vários arquivos por pasta.
- Arquivos grandes (Revit, DWG): o servidor abre uma sessão de upload resumável no Drive e o navegador envia direto, em partes (o Worker limita a requisição a cerca de 100 MB).
- Ordem de trabalho: (1) testar o envio com pasta; (2) lista completa para o dono e cadastro do Ivanildo; (3) enviar, listar e baixar arquivos por pasta.

- [ ] Tela para ver e restaurar fichas excluídas (a exclusão é lógica: colunas `excluida_em` e `excluida_por`; a pasta no Drive permanece).

## Próximas etapas (docs/ficha.md §12)
- [ ] Etapa 4: tela técnica do engenheiro e conversão da ficha para o formato do gerador (`schema/galpao-gabarito.json`), feita no servidor.
- [ ] Etapa 5: anexos (fotos do celular) para a pasta da obra no Drive; a tabela `anexos` já existe.
- [ ] Encarregado: o perfil existe, ainda sem telas.
- [ ] Histórico da obra (orçamento, contrato, documentos de projeto), a razão do subdomínio.
- [ ] Testar em Android, iPhone e computador.

## Decisões pendentes (docs/pendencias.md)
- Lista de cidades e tabela de preços; regra do frete; revisar a ficha com o dono.

## Segredos (nunca no repositório)
- `GOOGLE_CLIENT_SECRET` e `ENC_KEY`: segredos do Worker (`wrangler secret put`). Se a `ENC_KEY` for trocada, autorizar o Drive de novo em `/api/drive/autorizar`.
- Cliente OAuth `renovar-web` no projeto Google Cloud `renovar-517913`; o segredo fica no arquivo `.renovar-google-secret`, na pasta do usuário.
- As páginas `/privacidade` e `/termos` são públicas de propósito (exigência do Google). O app Access `renovar-paginas-publicas` libera só essas duas rotas.

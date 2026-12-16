# Próximos passos

Estado em 2026-12-16: app no ar, login funcionando, fichas salvas no banco, número AAAA-NNN ao enviar, Drive implementado e conta do engenheiro autorizada. **O teste de ponta a ponta do Drive (enviar uma ficha e ver a pasta) ainda não foi confirmado pelo dono.**

## Imediato
- [ ] Testar o envio: ficha de teste cria `Renovar-Sistema/2026-001 Cliente - Cidade` com `Comercial`, `Tecnico` e `ficha.json`.
- [ ] Depois do teste: apagar a ficha de teste e zerar o contador de 2026 (`contadores`), para a primeira obra real ser a 001.
- [ ] Cadastrar o e-mail do dono: política do Cloudflare Access (app `renovar`) e tabela `usuarios` (perfil `dono`).
- [ ] Opcional: aumentar o tempo de sessão global em Zero Trust > Settings > Authentication.
- [ ] Apagar o token de API da Cloudflare quando a fase terminar (vence em 2026-12-22). Fica no arquivo `.renovar-cf-token`, na pasta do usuário, fora do repositório.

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

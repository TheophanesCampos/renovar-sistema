# Pendências

O plano vigente é [plano-fluxo-completo.md](plano-fluxo-completo.md), aprovado em 16/12/2026 depois das rodadas 1 e 2 de dúvidas. As etapas são as issues #1 (E0) a #7 (E6) do repositório. Este arquivo guarda só o que depende de decisão ou de gente, fora do código.

## Depende de Theophanes/Ivanildo
- [ ] Confirmar a pasta no Drive da ficha de teste 2026-001, excluir o teste e zerar o contador de 2026
- [ ] Cadastrar e-mail e telefone reais do diretor (Ivanildo) e do encarregado, no Access e em `usuarios`
- [ ] Promover o usuário de Theophanes a `desenvolvedor` (instrução em `app/scripts/seed-teste.sql`)
- [ ] Apagar o token de API da Cloudflare que vence em 22/12/2026
- [ ] Revisar o PR da E0 e aprovar merge e deploy (nada sobe sem aprovação)

## Decidir quando a etapa pedir
- [ ] Lista de cidades/regiões e tabela de preços vigente de cada uma (E1)
- [ ] Regra do frete: origem, capacidade por viagem, custo por km (E1) — frete embutido no preço por m² já é regra
- [ ] Mapear cada campo da ficha para famílias e parâmetros do template do Revit (E1/E3)
- [ ] Acesso do diretor à pasta `Tecnico` do Drive (decidir no uso)

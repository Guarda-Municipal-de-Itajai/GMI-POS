# Registrar abordagem

Botão do app (29/12/2026), para a abordagem feita na ronda (a maioria não acontece nos POs).

- **App (`abordagem.js`):** Início › "Registrar abordagem" (com turno ou sem). Local e hora pelo GPS (rua e bairro pelo OpenStreetMap), o que foi abordado (pessoa, veículo ou os dois), quantas pessoas, placa, motivo (fundada suspeita), resultado, busca pessoal e observação **sem nomes, CPF ou telefone** (o app recusa CPF e telefone no texto).
- **Abordados:** quem tem acesso (`GMI.pode(U,"abordados")`) procura a ficha por nome, alcunha ou CPF, ou pelo rosto (quem tem o reconhecimento facial: `GMI_RECON.abrir({…, aoEscolher})`), e liga a pessoa. A abordagem entra na ficha (`abordados/{id}/abordagens`, com `origem:"abordagem"`), e a ficha soma `nAbordagens` e `ultima`.
- **Relatório:** gerado na hora (texto e PDF), com local, coordenadas, motivo, resultado e as pessoas ligadas. Não enviar por aplicativo de mensagem (NGA 002/2026, art. 90). As abordagens também entram no relatório do turno e no "Meu turno", sem nomes.
- **Dados:** `abordagens/{id}` (sem nomes de pessoas abordadas; só os ids das fichas). Regras: o GM grava a sua; ele e a Central, Supervisão e Comando leem; ninguém altera nem apaga.
- **Estatística:** a função `estatMensal` soma as abordagens registradas (`kpi.abordagens`, `kpi.pessoas`) e mostra no mapa dos Resultados (pontos roxos). A Central vê a lista do mês em "Resultados e inteligência".

# ROMU › Ocorrências

Central › ROMU › Ocorrências: registro dos relatórios de ocorrência da ROMU, ligados aos Abordados e marcados num mapa próprio da aba.

## Quem usa

As mesmas pessoas dos Abordados: Adm, Coordenação, Diretoria, Supervisão e os GMs marcados como ROMU. Nas páginas, `GMI.pode(u, "abordados")`; nas regras, `abordVer()`.

## Como funciona

1. "+ Nova ocorrência": cole o relatório. O modelo é "RELATÓRIO DE OCORRÊNCIA – GUARDA MUNICIPAL DE ITAJAÍ / ROMU", com estas partes:
   - as linhas `Natureza:`, `Data/Hora:`, `Local:` e `Guarnição:`;
   - a equipe em tópicos (`* Comandante: …`);
   - as seções `ENVOLVIDOS` (`* Papel: Nome, CPF …`), `VEÍCULO APREENDIDO` e `HISTÓRICO`, com o `Total apreendido:` em tópicos.
2. A leitura é feita no próprio computador; **nada vai para a IA**.
3. **Locais:** a linha `Local:` pode ter mais de um endereço, por exemplo "Rua A (abordagem) e Rua B, nº 390 (residência), bairro X, Itajaí/SC".
   - Cada endereço é procurado no OpenStreetMap, só dentro de Itajaí.
   - O marcador pode ser arrastado para corrigir o ponto.
   - Se um endereço não for achado, um clique no mapa marca esse local.
4. **Envolvidos:** são procurados nos Abordados pelo CPF. Sem CPF, a busca é pelo nome, e só liga se houver uma única ficha com esse nome.
   - Quem não estiver cadastrado pode entrar nos Abordados na hora, só com nome e CPF. A ficha fica sem foto até a próxima abordagem, e a origem fica marcada como `ocorrencia`.
5. Depois de salvar, a ocorrência aparece:
   - na lista e no mapa da aba, com filtro por período, natureza e busca por nome, CPF, VTR, endereço ou texto do histórico;
   - na ficha de cada envolvido nos Abordados, em "Ocorrências".

## Corrigir uma ocorrência

Na ocorrência, toque em "Editar". O relatório original abre para correção. Depois, "Ler relatório", conferir e "Salvar alterações".
- A mesma ocorrência é atualizada, sem criar outra.
- Os locais que não mudaram mantêm o ponto já ajustado no mapa, e os envolvidos já ligados continuam ligados.
- A versão anterior fica em `edicoes[]` (quando, quem, natureza, data e o texto), aparece em "Ver versões anteriores" e é registrada em `abordadosAcessos` (ação `edicao`).

## Dados (só no Firestore, nunca no repositório)

`ocorrenciasRomu/{id}`:
- `natureza`, `data` (AAAA-MM-DD) e `hora`;
- `localTxt` e `locais[]` (rótulo, endereço, bairro, latitude, longitude e fonte: OpenStreetMap, ajustado ou marcado);
- `guarnicao`, `vtr` e `equipe[]`;
- `envolvidos[]` (papel, nome, CPF, RG e `abordadoId`), `cpfs[]` e `abordadoIds[]`;
- `veiculo[]`, `apreensoes[]`, `historico` e `texto` (o relatório original);
- `criadoPor` e `criadoEm`.

Regras: leitura, criação e correção por quem usa; ninguém apaga; `criadoPor` e `criadoEm` são travados. Cada abertura fica registrada em `abordadosAcessos` (ação `ocorrencia`).

**Repositório público:** nenhum relatório, nome ou CPF entra no código, nos testes ou nos exemplos. Nos testes, use só relatórios fictícios.

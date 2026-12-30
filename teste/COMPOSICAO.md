# Composição da escala (`composicao.js`)

Aba **Composição** da Central. Nela se monta quem trabalha em cada equipe da escala híbrida, e com quem:

- **24x72:** ALPHA, BRAVO, CHARLIE e DELTA (entrada 06h) e GOLF, HOTEL, INDIA e JULIETT (entrada 08h). Cada equipe tem um inspetor e até 2 guarnições (GU-1 e GU-2 às 06h, GU-3 e GU-4 às 08h). A GU-3 faz a especializada até 19h e depois rádio patrulha.
- **12x12x12x60:** ECHO (dias de ALPHA e BRAVO) e FOX (dias de CHARLIE e DELTA), das 13h à 01h. Trio aparece como "Reforçada".
- **Guarnição:** dupla ou trio (2 ou 3 guardas). A equipe em que o guarda está define a escala dele (24x72 ou 12x12x12x60).
- **Fora da escala:** quem está na lista de guardas e em nenhuma equipe (administrativo, COI, comando…). Aparece no fim da aba.

## Quem faz o quê

| Ação | Quem |
|---|---|
| Ver a composição | Níveis 1 a 4 (o NIC só vê) |
| Montar duplas e trios, mover guarnições entre equipes, trocar inspetor e publicar a escala | Diretor Administrativo e Adm (`GMI.podeCompor` = `GMI.dirAdm`) |
| "Montar pelo plantão" (guarnições do dia) | Adm/Central, Coordenação, Diretoria e Supervisão (`GMI.podeMontarDia`) |
| Definir a especializada da GU-3 de cada equipe e marcar uma guarnição como **inseparável** | Adm/Central, Coordenação e Diretoria |
| Definir o perfil (guarda, supervisor, NIC) e o cargo de cada GM | Adm/Central, Coordenação e Diretoria (abas Cadastros e Guardas); a Supervisão só aprova cadastros pendentes |

Guarnição inseparável fica travada: ninguém troca os integrantes nem a remove até a Diretoria, a Coordenação ou o Adm desmarcar. Ela pode ser movida inteira para outra equipe.

## Como funciona

1. **Primeira vez:** "Carregar da escala publicada" lê o que já está em Minha escala (`config/escala`) e reconhece cada nome pela lista de guardas (nome de guerra ou nome completo). Nome que não está na lista fica marcado como "fora da lista" e aparece nos avisos. Ou "Começar do zero".
2. **Montar:** em cada guarnição, escolher os guardas na lista. Quem já está em outro lugar não aparece de novo; exonerado não aparece; afastado aparece com ⚠.
3. **Salvar rascunho** grava em `config/composicao` sem mudar o que a tropa vê.
4. **Publicar em "Minha escala"** só funciona sem erros (equipe sem inspetor, guarnição com 1 ou 4 guardas, guarda em dois lugares, exonerado na escala). Grava `config/escala` no mesmo formato que `escala.html` sempre leu (`PAIRS` e `XT`, por nome de guerra) e a tropa vê na hora. Matrículas não vão para `config/escala`.
5. **Guarnições do dia:** na aba Guarnições, o botão **Montar pelo plantão** cria as guarnições da data escolhida a partir da composição: a supervisão de cada equipe 24x72 (inspetor), as GUs da 24x72 (a GU-3 com a especializada) e as da 12x12x12x60. Quem está afastado na data sai e é listado. Falta só definir a VTR e o setor em Editar. Tocar de novo não duplica (cada guarnição tem um id fixo por dia: `esc_<data>_<equipe>_<n>`).

O ciclo de 4 dias começa na data de "Início do ciclo" (dia 1 = ALPHA, GOLF e ECHO).

## Integração com o resto

- **Guardas (`guardas.js`):** a lista de guardas é a fonte dos nomes. A aba Guardas mostra a equipe, a função e o regime de cada um e filtra por "Escala 24x72", "Escala 12x12x12x60" e "Fora da escala".
- **Afastamentos:** bloqueiam a montagem do dia e aparecem como aviso na composição; exoneração impede publicar.
- **Minha escala (`escala.html`):** o guarda com conta ligada à ficha abre direto no próprio nome.
- **Ordens de serviço (`ordens.js`):** as guarnições criadas pelo plantão só recebem missões depois que a VTR é definida.

## Regras do Firestore

Juntar às regras atuais (funções em `HIERARQUIA.md`). **Não substitua as regras inteiras.**

```
match /config/composicao {
  allow read: if gestor();
  allow write: if direcao() || perfil() == 'supervisao';
}
// recomendado: quem publica a escala é quem monta a composição (o NIC deixa de gravar)
match /config/escala {
  allow read: if aprovado();
  allow write: if direcao() || perfil() == 'supervisao';
}
```

`guarnicoes` continua com a regra atual (gestores criam). A trava de "inseparável" e da especializada é feita pela página; o rascunho inteiro é um texto JSON, então as regras não conseguem conferir campo a campo.

## Modelo de dezembro (enquanto a híbrida não for confirmada)

Com `GMI.ESCALA_HIBRIDA = false` (comum.js), a aba Composição mostra o modelo de dezembro (`composicaodez.js`): ALPHA, BRAVO, CHARLIE e DELTA (24x72, 08h; inspetores e COI 07h), ECHO e FOX (12h, 07h às 19h, 2 dias sim e 2 não) e Reforçada. A fonte é `config/escalaDez`, a mesma de "Minha escala".
- Escolha o mês: os publicados e os seguintes "em continuação" (mesmas equipes do último publicado).
- O Diretor Administrativo e o Adm mudam a função de cada GM (Inspetor, COI, NIC, Especializada, Assessoria), movem entre equipes, tiram e põem guardas, e publicam o mês (`meses.AAAA-MM`).
- "Montar pelo plantão" (aba Guarnições) usa o plantão do dia: inspetores da equipe 24h = Supervisão; demais em duplas na ordem da lista (sobra um, vira trio); ECHO/FOX do dia e Reforçada nos dias dela. COI, NIC e Assessoria não entram nas guarnições. Afastados ficam de fora.
- O editor da escala híbrida continua no código; volta quando `ESCALA_HIBRIDA = true`.

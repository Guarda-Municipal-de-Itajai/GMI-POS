# Ordens de serviço (ordens.js)

Na Central, a aba **Ordens de serviço** cadastra uma OS com seus pontos de observação, rondas e procedimentos. O app distribui a OS sozinho entre as guarnições em serviço. A guarnição recebe tudo na aba **Missões** do app da viatura, que já existia: aviso de nova missão, ponto no mapa, registro de PO e, agora, a lista de procedimentos da OS.

## Quem pode cadastrar

Quem entra na Central com perfil **Supervisão**, **Central** ou **Adm**. No app, "Adm" é o perfil `comando`. Para que administrador, coordenador, supervisores e diretores possam cadastrar OS, cada um precisa ter um desses três perfis, dado em Central → Cadastros.

## O que uma OS tem

- **Cabeçalho:** número, assunto, vigência (início e fim), dias da semana e procedimentos para todas as guarnições, um por linha.
- **Itens:** cada item é de um destes tipos:
  - **PO (1 no período)**, **PO a cada hora** ou **PO fixo**: um ou mais pontos, com horário e duração;
  - **Ronda**: dois ou mais pontos em sequência, no mesmo horário, feitos pela mesma guarnição.
- **Dados de cada item:** setor, número de guarnições, tipo de guarnição (vazio quer dizer as operacionais: Rádio Patrulha, Reforçada, Guarda Ambiental, Escola Guardada e Guardiã Delas) e observações.
- **Pontos:** os cadastrados em `dados.js` ou marcados no mapa.

## Como a distribuição funciona

1. **Quando roda:** a Central redistribui o dia de hoje sozinha sempre que uma OS é salva, suspensa ou reativada, e sempre que guarnições ou turnos entram ou saem de serviço.
   - O botão **Distribuir agora** força a distribuição para a data escolhida.
   - **Prévia do dia** mostra como ficaria, sem gravar.
2. **Quais OS entram:** só as ativas, dentro da vigência e num dos dias da semana marcados.
3. **Quem recebe cada item:** para cada vaga do item (o número de guarnições), a ordem de preferência é:
   1. uma guarnição do **mesmo setor** do item, a menos carregada, contando também as missões lançadas à mão;
   2. não havendo, qualquer guarnição elegível de outro setor;
   3. sem nenhuma guarnição em serviço, a missão fica para **qualquer guarnição do setor**, que a vê no app.
4. **Como cada ponto vira missão:** cada ponto vira uma missão em `missoes`, com id fixo `os_<OS>_<data>_<item>_<vaga>_<ponto>`.
   - Rodar de novo não duplica nada.
   - A guarnição já designada continua com a missão enquanto estiver em serviço.
   - Se ela encerrar o turno, a missão passa para outra.
5. **Suspender a OS ou tirar um item:** as missões do dia que vieram dela ficam **canceladas**. Elas não são apagadas, e o histórico de execução continua.

### Limites

- A distribuição acontece no navegador de quem está com a **Central aberta**. Se ninguém estiver com a Central aberta, as missões do dia só são geradas quando alguém abrir.
- As missões geradas por uma OS aparecem também no Planejamento. Se forem editadas lá, a próxima distribuição volta a deixá-las como a OS manda: **mude a OS, não a missão**.
- O setor das guarnições cadastradas pela Central é deduzido assim: "Setor 1" é Centro, "Setor 2" é Cordeiros e "Setor 3" é São Vicente. A guarnição que inicia o turno pelo app informa o setor exato.

## Regras do Firestore

Coleção nova: **`ordens`**. Junte às regras atuais, **sem substituí-las**, algo como:

```
match /ordens/{id} {
  allow read: if aprovado();
  allow write: if gestor();
}
```

`aprovado()` e `gestor()` são as funções do `ESCALA.md`. A distribuição grava em `missoes` com o login de quem está na Central, e as regras atuais já devem permitir isso, porque o Planejamento já grava ali.

## Testes

A lógica de distribuição está em `GMI_OS.planejar()`. É uma função pura, que não usa Firebase.

Foi testada em 14 casos:
- divisão por setor e por tipo de guarnição;
- ronda inteira numa guarnição só;
- rodar de novo sem mudanças;
- guarnição que entra ou encerra o turno;
- dias da semana;
- suspensão da OS;
- equilíbrio de carga.

Também foi testada de ponta a ponta, com Firebase simulado: cadastro pela Central e chegada das missões e dos procedimentos na viatura.

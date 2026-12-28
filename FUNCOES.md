# Funções do sistema (interruptores)

Central › Gestão › **Funções do sistema** (só o Adm, `funcoes.js`). Liga e desliga cada aba da Central e cada botão do app da viatura **sem apagar código nem dados**.

- Grava em `config/funcoes`: `{ desligadas: ["c:he", "a:psi", …], por, em, hist: [ { em, por, desligou, ligou } ] }` (últimas 30 mudanças). Regra do Firestore: todos os perfis ativos leem, só o `comando` escreve.
- Ids: `c:<aba>` = `data-t` da aba na Central (`#mzbox`); `a:<botão>` = `data-act` do botão no app (início sem turno e em turno).
- `GMI.ligado(id)` e `GMI.ouvirFuncoes(db, cb)` em `comum.js`. Na Central, `vis(t)` já considera o interruptor (menu, Área do Supervisor, `irPara`); no app, `funcOk(a)`/`filtraTiles` em `index.html`.
- Quem não é Adm deixa de ver o desligado. O Adm continua vendo, apagado e marcado "desligada", para conferir.
- Sempre ligadas (não aparecem para desligar): Ao vivo, Cadastros, Erros do sistema, Funções do sistema. No app, as ações do turno (iniciar turno, PO, ronda, status, relatório, SOS) e "O que mudou" não têm interruptor.
- **Função nova:** se for aba da Central, ela entra sozinha na lista (vem do `#mzbox`); ponha a descrição em `DESC_C`. Se for botão do app, acrescente em `APP` no `funcoes.js`.

## Menu da Central

4 grupos (`MENU_G` em `central.html`): Operação, Pessoal, ROMU e Gestão. O título do grupo recolhe e abre (lembrado no navegador, `localStorage.gmiMenuRecol`); o grupo da aba aberta nunca fica recolhido.

## O que mudou (`novidades.js`)

Lista de novidades por versão, com o público de cada item (`todos`, `abordados`, `gestor`, `adm`). Abre sozinha uma vez por versão (espera as janelas da entrada fecharem) e pelo botão "O que mudou" (app: grupo Apoio; Central: fim do menu). Versão nova: bloco novo **no início** de `NOV`, com `id` maior. Sem nomes nem dados pessoais.

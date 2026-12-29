# Lista de guardas (`guardas.js`)

Cadastro funcional de todos os guardas, importado da planilha "Dados Guardas Municipais". A aba **Guardas** fica na Central, e cada guarda tem **Minha ficha** no app.

## Privacidade: leia antes

- **O repositório é público.** A planilha (`*.xlsx`) e o arquivo convertido (`guardas*.json`) **nunca** entram aqui: o `.gitignore` bloqueia os dois.
- **A conversão roda no computador,** fora deste repositório, com `gerar_guardas_json.py`, que fica na pasta do projeto da escala. Só saem os campos combinados com o comando.
- **Não entram no app:** CPF, RG, número do porte, número de registro e validade da CNH, avaliação, filiação, endereço, telefone particular, data de nascimento e escolaridade.
- **Depois de importar,** apague o `.json` ou guarde-o em local protegido.

## Campos e quem vê

| Dado | Coleção | Quem lê |
|---|---|---|
| Nome, nome de guerra, matrícula, telefone funcional, tipo sanguíneo | `guardas_pub/{matricula}` | Níveis 1 a 4 (Adm, Central, Coordenação, Diretoria, Supervisão, NIC) |
| Os de cima, mais categoria da CNH e ETSP | `guardas/{matricula}` | Níveis 1 a 3 (Adm, Central, Coordenação, Diretoria) e **o próprio guarda** |

- **Importar:** só o Diretor Administrativo (`users.funcao = "diretor_adm"`) e o Adm (`GMI.dirAdm`). Ele mantém o quadro de guardas atualizado.
- **Por que duas coleções:** o Firestore não restringe a leitura campo a campo, então o que não é de serviço fica num documento separado.
- **Dados pessoais não entram** (decisão do comando, 13/12/2026): filiação, endereço, telefone particular, data de nascimento, escolaridade e validade da CNH ficam fora do app, para todos os perfis. O conversor nem lê essas colunas.
- **Exceção – Gestão funcional** (pedido do Comandante, 28/12/2026): a **maior escolaridade** é registrada na ficha funcional (`fichaFuncional/{matricula}`, `gestaofuncional.js`), que só o Adm, o Comandante e os diretores administrativo e operacional veem. Ela não vem da planilha (o conversor continua sem ler a coluna): é digitada na própria ficha e não aparece em nenhuma outra tela.

As permissões estão em `PERM` no `comum.js` (`guardasLista`, `guardasFicha`, `guardasImportar`). Ver `HIERARQUIA.md`.

## Como atualizar a lista

1. **Converter a planilha no computador**, na pasta do projeto da escala:
   ```
   python3 gerar_guardas_json.py "Dados Guardas Municipais - 2026.xlsx"
   ```
   Isso gera `guardas-2026.json` e avisa quais linhas ficaram de fora (sem matrícula, por exemplo).
2. **Importar o arquivo:** Central → aba **Guardas** → "Importar lista de guardas" → escolher o arquivo. A página mostra quantos guardas são novos, quantos mudaram e quantos estão iguais.
3. **Confirmar** em **Importar**.

Guardas que saíram da planilha **não são apagados**. Apagar uma ficha é feito à mão, no console, e só depois de combinado.

## Ligação com as contas do app

- **Como liga:** a ficha é ligada à conta do app pela matrícula, guardada no campo `uid` da ficha. A ligação é automática sempre que alguém dos níveis 1 a 3 abre a Central.
- **Uma conta por ficha:** só fichas ainda sem conta são ligadas. Para corrigir uma ligação errada, apague o campo `uid` no console.
- **Na aba Cadastros,** cada pessoa mostra uma destas situações:
  - "✓ Consta na lista", com o nome de guerra;
  - "⚠ Matrícula não consta na lista de guardas";
  - "⚠ Matrícula já ligada a outra conta".

  Isso ajuda a conferir quem pede acesso antes de aprovar.
- **Matrícula travada:** o próprio usuário não pode mudar a matrícula do cadastro (ver a regra de `users` em `HIERARQUIA.md`). Sem isso, alguém poderia trocar a matrícula para ler a ficha de outro guarda.
- **Escalar guardas sem conta:** na aba Guarnições, a lista de nomes também passa a sugerir os guardas sem conta no app.

## Cargo de cada GM

- **O que é:** a função do guarda na Guarda. Não confundir com o perfil de acesso ao app (`HIERARQUIA.md`).
- **Cargos:** Rádio Patrulha, Reforçada, Escola Guardada, Guardiã Delas, NIC, Drones, COI, Administrativo, Supervisor, Diretor, Comandante (chave `coordenador`), Corregedor e Ouvidor. A lista fica em `CARGOS`, no `guardas.js`.
- **Quem define:** o Diretor Administrativo e o Adm (`GMI.pode(u,"cargos")` usa `GMI.dirAdm`), na aba Guardas, pela coluna Cargo.
- **Onde aparece:** na lista, no filtro "Cargo: …", na aba Cadastros e em Minha ficha.

## Situação: na escala ou afastado

Cada guarda está **Na escala** ou **afastado**. Os afastamentos ficam na coleção `afastamentos`:

| Campo | O que é |
|---|---|
| `matricula` | De quem |
| `tipo` | `ferias`, `licenca_premio`, `licenca_medica` (atestado), `licenca_nao_remunerada` ou `exonerado` |
| `inicio` | Data de início |
| `fim` | Data de término. **Vazio = tempo indeterminado.** A exoneração não tem término |
| `obs` | Observação curta. **Nunca diagnóstico ou CID** |
| `cancelado` | `true` quando alguém tocou em Excluir. Nada é apagado, para ficar o histórico |

**Quem registra:**
- **Diretor Administrativo e Adm:** todos os tipos, inclusive licença médica. Regra em `GMI.podeAfastar`, no `comum.js`.
- **NIC:** vê, mas não registra.
- **O guarda:** não vê os afastamentos (são dados de saúde e de pessoal).

**Onde registrar:** na aba Guardas, no botão **Afastamentos** de cada guarda. Nesse mesmo lugar ficam o histórico e os botões **Encerrar hoje** (para o que estava por tempo indeterminado) e **Excluir**.

### Na montagem da escala (aba Guarnições)

- **Ao salvar,** a guarnição é recusada se algum integrante estiver afastado na data, com o motivo e até quando.
- **Sugestões de nomes:** a lista não mostra quem está afastado na data escolhida.
- **Guarnição já montada** (copiada do dia anterior ou feita antes do atestado) mostra "⚠ Afastado(s) nesta data".
- **Como o nome é reconhecido:** pelo nome de guerra, pelo nome completo ou pelo nome da conta do app, com ou sem "GM". Se dois guardas têm o mesmo nome, a checagem não decide por nenhum deles; use nomes de guerra distintos.

**Na aba Guardas:**
- **"Situação em":** escolhe a data, para ver quem estará afastado num dia futuro.
- **Filtros:** "Na escala", "Afastados", "Sem cargo definido" e por cargo.

**Exonerado:** a aba Cadastros sugere mudar o perfil da conta para Inativo.

## Regras do Firestore

Junte estas regras às atuais. As funções `aprovado()`, `gestor()`, `direcao()` e `meuNivel()` estão no `HIERARQUIA.md`.

```
match /guardas/{mat} {
  allow read: if direcao() || (request.auth != null && resource.data.uid == request.auth.uid);
  allow write: if meuNivel() <= 2;
  // importar e definir o cargo: dirAdm(); níveis 1 a 3 ainda ligam a conta (uid)
  allow update: if direcao()
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['uid', 'vinculadoEm', 'cargo', 'cargoPor', 'cargoEm']);
}
match /guardas_pub/{mat} {
  allow read: if gestor();
  allow write: if meuNivel() <= 2;
  allow update: if direcao()
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['uid', 'vinculadoEm', 'cargo', 'cargoPor', 'cargoEm']);
}
// férias, licenças e exoneração: níveis 1 a 3; a Supervisão só a licença médica. Nada é apagado (Excluir marca "cancelado").
match /afastamentos/{id} {
  allow read: if gestor();
  allow create: if direcao()
    || (perfil() == 'supervisao' && request.resource.data.tipo == 'licenca_medica');
  allow update: if direcao()
    || (perfil() == 'supervisao' && resource.data.tipo == 'licenca_medica' && request.resource.data.tipo == 'licenca_medica');
  allow delete: if false;
}
```

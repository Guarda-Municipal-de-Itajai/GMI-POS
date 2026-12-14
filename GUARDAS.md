# Lista de guardas (`guardas.js`)

Cadastro funcional de todos os guardas, importado da planilha "Dados Guardas Municipais". A aba **Guardas** fica na Central, e cada guarda tem **Minha ficha** no app.

## Privacidade: leia antes

- **O repositório é público.** A planilha (`*.xlsx`) e o arquivo convertido (`guardas*.json`) **nunca** entram aqui: o `.gitignore` bloqueia os dois.
- **A conversão roda no computador,** fora deste repositório, com `gerar_guardas_json.py`, que fica na pasta do projeto da escala. Só saem os campos combinados com o comando.
- **Não entram no app:** CPF, RG, número do porte, números de registro da CNH e a avaliação.
- **Depois de importar,** apague o `.json` ou guarde-o em local protegido.

## Campos e quem vê

| Dado | Coleção | Quem lê |
|---|---|---|
| Nome, nome de guerra, matrícula, telefone funcional, tipo sanguíneo | `guardas_pub/{matricula}` | Níveis 1 a 4 (Adm, Central, Coordenação, Diretoria, Supervisão, NIC) |
| Os de cima, mais CNH (categoria e validade), escolaridade, ETSP, nascimento, telefone particular, endereço, filiação | `guardas/{matricula}` | Níveis 1 a 3 (Adm, Central, Coordenação, Diretoria) e **o próprio guarda** |

- **Importar:** só os níveis 1 e 2 (Adm, Central, Coordenação).
- **Por que duas coleções:** o Firestore não restringe a leitura campo a campo, então os dados pessoais ficam num documento separado.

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

## Regras do Firestore

Junte estas regras às atuais. As funções `aprovado()`, `gestor()`, `direcao()` e `meuNivel()` estão no `HIERARQUIA.md`.

```
match /guardas/{mat} {
  allow read: if direcao() || (request.auth != null && resource.data.uid == request.auth.uid);
  allow write: if meuNivel() <= 2;
  // níveis 1 a 3 só ligam a conta (uid)
  allow update: if direcao()
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['uid', 'vinculadoEm']);
}
match /guardas_pub/{mat} {
  allow read: if gestor();
  allow write: if meuNivel() <= 2;
  allow update: if direcao()
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['uid', 'vinculadoEm']);
}
```

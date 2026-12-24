# Minha escala (escala.html)

Página do GMI-POS onde cada guarda vê os próprios horários da escala híbrida (24x72 com 12x12x12x60): o que está fazendo agora, o próximo plantão, a rotina de pausas, o calendário do mês e as noites de hora extra. Também exporta os plantões para a agenda do celular (.ics).

- **Login:** o mesmo do aplicativo. Quem publica a escala é definido pela hierarquia (ver `HIERARQUIA.md`).
- **Botões:** "Minha escala" na tela de início de turno (`index.html`) e "Escala" no topo da Central (`central.html`).

## Onde ficam os nomes

**Os nomes dos guardas nunca entram neste repositório**, porque ele é público. A escala fica no Firestore, no documento `config/escala`:

| Campo | Conteúdo |
|---|---|
| `json` | Texto JSON com `inicio` (AAAA-MM-DD), `descricao`, `PAIRS` e `XT`. É texto porque o Firestore não aceita listas dentro de listas. |
| `atualizadoEm` | Data e hora da publicação, em milissegundos. |
| `atualizadoPor` | Nome de quem publicou. |

- **Publicar a escala:** o caminho normal agora é a aba **Composição** da Central (ver `COMPOSICAO.md`), que grava `config/escala` sem arquivo nenhum. O jeito antigo continua: em `escala.html`, área "Escala publicada (Central)", escolher o `.json` e tocar em "Publicar para a tropa". Quem publica é o Diretor Administrativo (ou o Adm): `GMI.dirAdm`.
- **Baixar a escala:** o botão "Baixar a escala atual" salva a versão publicada.
- **Arquivo de janeiro de 2027:** `escala-janeiro-2027.json`. Ele fica **fora** do repositório, e o `.gitignore` bloqueia `escala*.json`.

## Como cada guarda acha o próprio nome

1. Se a conta estiver ligada à ficha da lista de guardas (`GUARDAS.md`), a página abre direto no nome de guerra dele.
2. Se o cadastro em `users/{uid}` tiver o campo `escalaNome`, a página abre direto nesse nome e o guarda não pode trocar.
3. Se não tiver, o guarda escolhe o nome uma vez na lista. A página tenta gravar `escalaNome` no cadastro dele; se as regras não deixarem, a escolha fica só no celular.

Gestores (níveis 1 a 4 da hierarquia) podem ver a escala de qualquer guarda pelo botão "Trocar nome".

## Regras do Firestore

A página precisa de duas permissões:

1. **Ler `config/escala`:** qualquer usuário aprovado.
2. **Gravar `config/escala`:** só gestores.

Opcional: o próprio guarda grava `escalaNome` no seu cadastro.

Se as regras atuais já cobrem `config/{doc}` dessa forma (a página de Instruções usa `config/instrucao`), não é preciso mudar nada. Se não cobrem, este é um modelo para juntar às regras existentes no console do Firebase (projeto `gmi-pos`, Firestore, Regras). **Não substitua as regras inteiras: junte só o que faltar.**

```
// aprovado() e gestor(): ver HIERARQUIA.md
match /config/escala {
  allow read: if aprovado();
  allow write: if gestor();
}
// opcional: o guarda grava só o próprio escalaNome, uma vez
match /users/{uid} {
  allow update: if request.auth.uid == uid
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['escalaNome'])
    && !('escalaNome' in resource.data);
}
```

## A lógica da escala

O código depois de `function start(D, ME, db, gestor)` é o mesmo do simulador e do app "Minha Escala GM", em `../app-escala/`. Ele é gerado a partir de lá por `../gerar_escala_html.py`, na pasta do projeto da escala.

**Se mudar uma regra da escala** (horários, pausas ou o rodízio da hora extra), mude também o simulador, o doc da proposta e o deck. A escala é uma decisão do comando: proponha antes de aplicar.

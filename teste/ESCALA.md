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

## Escala de dezembro de 2026 (`escaladez.js`)

Dezembro ainda segue o modelo antigo, e a página mostra um cartão "Escala de dezembro" por cima da escala nova até 31/12 (depois some sozinho):

- **24x72:** ALPHA, BRAVO, CHARLIE e DELTA, das 08h às 08h (inspetores e COI das 07h às 07h), em ciclo de 4 dias (01/12 = BRAVO).
- **12x12x12x60 diurno:** ECHO e FOX, das 07h às 19h, em dois dias seguidos (1 e 2) e dois de folga (01/12 = FOX 1).
- **Reforçada:** das 13h à 01h, nos dias de ALPHA e BRAVO.
- **Afastados no mês** (licença-prêmio, licença para tratamento de saúde): aparecem sem plantões.
- Os nomes ficam em `config/escalaDez` (campo `json`, texto). Publica o Diretor Administrativo (ou o Adm) na área da Central desta página, a partir de `escala-dezembro-2026.json`, guardado **fora** do repositório.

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

## Escala híbrida suspensa (26/12/2026)

Por decisão do Diretor Operacional, a escala híbrida (Índia, Golf…) não foi confirmada e **não aparece para os GMs**. Vale o modelo de dezembro: ALPHA, BRAVO, CHARLIE e DELTA 24h das 08h (24x72); ECHO e FOX 12h, 2 dias sim e 2 não (07h às 19h); Reforçada nos dias de ALPHA e BRAVO.
- Meses sem escala publicada são projetados do último mês publicado (mesmas equipes, ciclo continuando): `GMI.projetarEscalas` (`comum.js`). Publicar um mês (`config/escalaDez`, `meses.AAAA-MM`) substitui a projeção daquele mês.
- `GMI.ESCALA_HIBRIDA = false`: Minha escala esconde a híbrida (só o Adm tem o botão para conferir), e o fim do plantão, o lembrete e as horas extras não usam a híbrida.
- Para voltar a usar a híbrida, quando o comando confirmar: `ESCALA_HIBRIDA = true` em `comum.js`.

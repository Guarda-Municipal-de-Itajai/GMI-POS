# Minha escala (escala.html)

Página do GMI-POS onde cada guarda vê os próprios horários da escala híbrida (24x72 com 12x12x12x60): o que está fazendo agora, o próximo plantão, a rotina de pausas, o calendário do mês e as noites de hora extra. Também exporta os plantões para a agenda do celular (.ics).

- **Login:** o mesmo do aplicativo (`users`, papéis `guarnicao`, `supervisao`, `central` e `comando`).
- **Botões:** "Minha escala" na tela de início de turno (`index.html`) e "Escala" no topo da Central (`central.html`).

## Onde ficam os nomes

**Os nomes dos guardas nunca entram neste repositório**, porque ele é público. A escala fica no Firestore, no documento `config/escala`:

| Campo | Conteúdo |
|---|---|
| `json` | Texto JSON com `inicio` (AAAA-MM-DD), `descricao`, `PAIRS` e `XT`. É texto porque o Firestore não aceita listas dentro de listas. |
| `atualizadoEm` | Data e hora da publicação, em milissegundos. |
| `atualizadoPor` | Nome de quem publicou. |

- **Publicar a escala:** Central, Supervisão ou Comando abre `escala.html` e, na área "Escala publicada (Central)", escolhe o arquivo `.json` e toca em "Publicar para a tropa".
- **Baixar a escala:** o botão "Baixar a escala atual" salva a versão publicada.
- **Arquivo de janeiro de 2027:** `escala-janeiro-2027.json`. Ele fica **fora** do repositório, e o `.gitignore` bloqueia `escala*.json`.

## Como cada guarda acha o próprio nome

1. Se o cadastro em `users/{uid}` tiver o campo `escalaNome`, a página abre direto nesse nome e o guarda não pode trocar.
2. Se não tiver, o guarda escolhe o nome uma vez na lista. A página tenta gravar `escalaNome` no cadastro dele; se as regras não deixarem, a escolha fica só no celular.

Gestores (Supervisão, Central e Comando) podem ver a escala de qualquer guarda pelo botão "Trocar nome".

## Regras do Firestore

A página precisa de duas permissões:

1. **Ler `config/escala`:** qualquer usuário aprovado.
2. **Gravar `config/escala`:** só gestores.

Opcional: o próprio guarda grava `escalaNome` no seu cadastro.

Se as regras atuais já cobrem `config/{doc}` dessa forma (a página de Instruções usa `config/instrucao`), não é preciso mudar nada. Se não cobrem, este é um modelo para juntar às regras existentes no console do Firebase (projeto `gmi-pos`, Firestore, Regras). **Não substitua as regras inteiras: junte só o que faltar.**

```
function perfil() { return get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role; }
function aprovado() { return request.auth != null && perfil() in ['guarnicao','supervisao','central','comando']; }
function gestor() { return request.auth != null && perfil() in ['supervisao','central','comando']; }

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

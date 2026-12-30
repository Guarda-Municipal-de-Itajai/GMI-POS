# Segurança das contas (`seguranca.js`)

## Login em duas etapas do Adm

- **Quem usa:** só o perfil Adm (`comando`), porque essa conta acessa tudo.
- **Ativar:** na Central, botão "⚠ Ativar duas etapas". Instale o Google Authenticator ou o Microsoft Authenticator, leia o QR Code e confirme com o primeiro código.
- **Depois de ativado:** em todo login (Central, app, Instruções, Escala, Horas extras), o sistema pede o código de 6 dígitos.
- **Onde fica cada coisa:**
  - `mfaSegredos/{uid}`: o segredo, gravado só pelas funções do Firebase (GMI-APP › `firebase/functions`). Ninguém lê pelo app.
  - `mfa2/{uid}`: indica que as duas etapas estão ativas.
  - `sessao2fa/{uid}`: a sessão conferida.
- **Proteção nas regras:** enquanto não houver uma sessão conferida *para aquele login* (`auth_time` do token) e com menos de 12 h, a conta Adm fica sem perfil. Quem souber a senha, mas não tiver o celular, não acessa nada.
- **Tentativas:** 5 códigos errados em 10 min bloqueiam por 10 min. Um código já usado não vale de novo.
- **Trocar de celular:** use o mesmo botão (pede o código atual).
- **Perdeu o celular:** o dono do Firebase apaga o documento `mfa2/{uid}` no console do Firestore. O Adm entra só com a senha e ativa de novo.

## Saída automática por inatividade

Vale na Central e nas páginas de gestão (Escala, Horas extras e Instruções, para quem é gestor), e na página da psicóloga. Não vale no app da viatura.

Todos os perfis: **24 h sem uso** (um plantão inteiro). Até 29/12/2026 eram 15 min para o Adm e 30 min para os demais; o Diretor Operacional pediu para não deslogar ninguém durante o serviço.

O aviso aparece 60 s antes, com o botão "Continuar conectado". A contagem vale para todas as abas abertas no mesmo computador.

## Várias telas ao mesmo tempo (26/12/2026)

Cada login (o `auth_time` do token) tem a sua sessão no mapa `s` de `sessao2fa/{uid}`, que guarda até 10 sessões ainda válidas. Assim, entrar em outro aparelho ou janela e conferir o código lá não derruba a Central que já estava aberta. Antes, a sessão nova substituía a anterior e a tela antiga passava a receber "Sem acesso: permission-denied".
- Os campos `authTime` e `ate` continuam com a última sessão, para compatibilidade.
- As regras, a função `exigeAbordados` e o `seguranca.js` aceitam os dois formatos.


## Ao vivo não conta como parado

Na Central, com a aba Ao vivo aberta e a janela visível, a saída por inatividade não acontece (acompanhamento das viaturas). Nas outras abas e páginas, vale o limite de 24 h. A sessão das duas etapas continua vencendo em 12 h.

## Lembrar este aparelho por 24 horas (27/12/2026)

Na tela do código das duas etapas há a caixa **"Lembrar este aparelho por 24 horas"** (use só no celular ou computador pessoal).
- Marcada: a função `adm2faEntrar` gera um token aleatório que fica só no aparelho (`localStorage`, `gmi2faAp_<uid>`); no servidor fica só o hash, com a validade (`mfaSegredos/{uid}.aparelhos`, no máximo 5 aparelhos).
- Nas 24 horas seguintes, um login novo nesse aparelho abre a sessão sem pedir o código (`adm2faAparelho`), e a saída automática por inatividade não acontece nesse aparelho.
- Passadas as 24 horas, o código volta a ser pedido (e a caixa pode ser marcada de novo). Em outro aparelho, nada muda.
- Perdeu o aparelho lembrado: o prazo acaba sozinho em até 24 h; para cortar na hora, apague o campo `aparelhos` em `mfaSegredos/{uid}` no console.

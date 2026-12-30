# Fim do plantão pela escala (`fimplantao.js`)

**Problema:** guardas foram para casa com o serviço aberto e a localização ligada.

## Como funciona

Ao iniciar ou retomar o serviço, o app calcula a hora em que o plantão do GM termina:

1. **Escala mensal no modelo antigo** (`config/escalaDez`: dezembro de 2026 no campo `json` e os meses seguintes em `meses.AAAA-MM`), com as mesmas regras de `escaladez.js`: 24x72 das 08h às 08h (inspetores e COI das 07h às 07h), ECHO e FOX das 07h às 19h e Reforçada das 13h à 01h.
2. **Escala nova publicada** (`config/escala`, híbrida), com as mesmas regras de `escala.html` e `horasextras.js`. Só vale nos dias que nenhum mês do modelo antigo cobre.
3. **Hora extra confirmada** (`horasextras`, reserva do próprio GM). Se começar até 1 h depois do fim do plantão, o fim passa a ser o da hora extra. Se o serviço for só a hora extra, vale o horário dela.
4. **Sem nada disso**, o GM escolhe a hora de término numa lista ou informa outro horário.

O nome do GM na escala vem de `users.escalaNome`, da ficha em Guardas (nome de guerra ou nome) ou da escolha feita em Minha escala. O serviço pode começar até 3 h antes da hora de entrada.

## Avisos

| Quando | O que acontece |
|---|---|
| 30 min antes | Aviso na tela e notificação do Android |
| No fim | Tela cheia com som e vibração: **Encerrar o serviço agora** ou **Continuo em serviço** |
| A cada 15 min | O aviso se repete (notificações em +15 e +30 min) |
| 60 min depois, sem resposta | **A localização é pausada.** O serviço continua aberto para ser encerrado, e a Central vê "localização pausada (fim do plantão)" |

As notificações ficam agendadas no Android e tocam mesmo com o app fechado. A partir do APK 1.0.25, o próprio serviço de localização também pausa sozinho, mesmo com o app congelado.

**Continuo em serviço** pede o motivo e prorroga o serviço por 1 h. Os motivos são: ocorrência em andamento, hora extra, aguardando rendição, retornando à base ou escala errada. Se a localização estava pausada, ela volta. Na tela inicial, o cartão "Fim do plantão" mostra o horário e tem o botão "Horário errado? Alterar".

## Central

- Faixa de alertas: "VTR X: plantão terminou às HH e o serviço continua aberto", a partir de 15 min depois do fim.
- Painel do supervisor: o mesmo alerta, com botão OK (chave `fp|turno|fim`).
- Linha do tempo: os eventos `fim_plantao`, `fim_plantao_prorrogado` (com o motivo) e `fim_plantao_pausa`.

## Campos no turno

`fimPrevisto` (ms), `fimFonte`, `fimMotivo`, `pausaFimPlantao` (ms, ou `null` quando retomado).

Se as regras de horário da escala mudarem em `escaladez.js` ou `escala.html`, mude também em `fimplantao.js`.

## Lembrete de plantão sem turno (26/12/2026)

A tela inicial do app (sem turno) confere a escala do mês, a escala publicada e as horas extras confirmadas do GM (`GMI_FIMPL.janelas`).
- **Plantão agora:** de 10 min depois da hora de entrada até 1 h antes do fim (os GMs não chegam antes). Se o turno não foi iniciado, aparece o cartão "Você está de plantão" e, uma vez por plantão, a janela com "Iniciar turno agora".
- **Notificações no APK:** ficam agendadas para os próximos 7 dias, 10 min e 40 min depois da hora de entrada, e tocam mesmo com o app fechado (canal `gmi_plantao`, ids 7301 a 7328).
- **Ao iniciar o turno:** as notificações do plantão em curso são canceladas; as dos próximos plantões continuam.
- **Hora extra emendada no plantão:** entra na mesma janela.
- **Para reagendar:** as notificações são refeitas cada vez que o app abre na tela inicial. Por isso, as horas extras confirmadas depois dependem de o GM abrir o app de novo.


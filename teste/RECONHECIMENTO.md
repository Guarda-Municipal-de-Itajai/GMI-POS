# ROMU › Reconhecimento facial

**Quem usa:** o Adm que é Diretor Operacional e os integrantes da ROMU que **ele** autorizar. A autorização fica em Central › Cadastros › "Reconhecimento facial", e a caixa só fica ativa para quem já está marcado como ROMU.
- Só o Diretor Operacional marca e desmarca a autorização (`users.reconhecimento`) e lê o registro das buscas ("Registro das buscas", na própria tela).
- Nas páginas: `GMI.pode(u, "reconhecimento")` e `GMI.pode(u, "reconhecimentoAutorizar")`.
- Nas regras: `reconhecer()` e `dirOp()`. Para o Adm, as duas etapas valem pelo `perfil()`.

O botão "Reconhecimento facial" fica em Abordados, no app e na Central (aba ROMU).

## Como funciona

- Roda **no próprio aparelho**, com o SFace desde 27/12/2026 (ver "Troca para o SFace" abaixo). **As fotos não vão para nenhum serviço de fora.**
- **Índice:** ao abrir a tela, o aparelho calcula a assinatura de cada foto de rosto dos Abordados (frente, perfil e as fotos de frente das abordagens anteriores) e guarda em `biometria/{abordadoId}`. As fotos sem rosto utilizável ficam de fora (`sem`). Só as fotos novas são calculadas.
- **Busca:** de 1 a 3 fotos do rosto da pessoa, tiradas na hora ("Tirar foto") ou já guardadas no aparelho ("Anexar foto", que aceita várias de uma vez). Cada foto passa pelo controle de qualidade:
  - um rosto só;
  - detecção com confiança de pelo menos 0,85;
  - rosto com pelo menos 110 px;
  - rosto sem corte na borda;
  - de frente (nariz entre os olhos) e com a cabeça pouco inclinada;
  - nitidez mínima.
- As fotos boas precisam concordar entre si (distância de até 0,5). A busca usa a média delas.
- **Cálculo da assinatura:** o rosto é recortado com margem e ampliado para cerca de 320 px. Assim, o rosto pequeno de uma foto de corpo inteiro é analisado no mesmo tamanho de um rosto de perto. A assinatura é a média da versão normal com a espelhada. Só fotos de rosto de frente servem de referência; perfil fica de fora. Quando o cálculo muda, `MODELO` muda e o índice é refeito sozinho.
- **Resultado:** até 3 candidatos, pela menor distância às referências da pessoa:
  - até **0,45**, "Semelhança alta" (verde), e só para o 1º lugar, quando ele fica pelo menos 0,05 à frente do 2º;
  - até **0,55**, "Semelhança possível" (laranja);
  - acima disso, não aparece. A referência do face-api para "mesma pessoa" é abaixo de 0,6.
- O índice de semelhança em % é só para leitura: 0,35 → 98%, 0,45 → 88%, 0,55 → 50%.
- O resultado é um **indicativo**: a identidade se confirma pelo documento. Cada busca fica em `reconhecimentoLog`, com quem buscou, quando, quantas fotos e os candidatos com a distância. Ninguém apaga.

## Precisão

Na prática, o que mais pesa é a qualidade das fotos: luz, distância, rosto de frente, sem boné nem óculos escuros. Também ajudam mais fotos de referência por pessoa, porque cada abordagem nova soma fotos. Se a precisão não bastar, os cortes podem ser ajustados no topo de `reconhecimento.js` (`FORTE` e `POSSIVEL`). Se o modelo for trocado, mude `MODELO`: o índice é refeito sozinho.

## Dados (só no Firestore, nunca no repositório)

| Coleção | O que guarda | Quem |
|---|---|---|
| `biometria/{abordadoId}` | `descs[]` (foto, tipo e os 128 números), `sem[]`, `modelo`, `em` | lê e grava quem usa o reconhecimento; ninguém apaga |
| `reconhecimentoLog/{x}` | `uid`, `em` (hora do servidor), `fotos`, `resultado[]` (id e distância), `modelo` | cria quem usa o reconhecimento; só o Diretor Operacional lê; ninguém altera nem apaga |

A biometria do rosto é dado pessoal sensível (LGPD). O uso fica restrito e registrado. Antes de ampliar o acesso, consulte a Procuradoria.

## Rosto igual em cadastros diferentes

Quando o índice é preparado e há fotos novas, o reconhecimento compara as referências de **fichas diferentes**. Se a distância ficar até 0,45 (semelhança alta), grava um aviso em `abordadosAlertas/{a_b}` com os nomes e a distância. Pode ser a mesma pessoa usando outro nome ou documento.
- **Onde aparece:** no painel "⚠ Rosto igual em cadastros diferentes", no topo dos Abordados da Central, e na ficha de cada um. Só para quem usa o reconhecimento (regra `reconhecer()`).
- **O que fazer:** marcar "Mesma pessoa", com anotação, ou "Pessoas diferentes". Aviso resolvido não volta.
- **Verificação completa:** "Verificar todos agora" (`GMI_RECON.verificarTodos`).


## Busca só com o índice completo

- Enquanto as fotos dos Abordados são preparadas (primeira vez, ou depois de mudar o `MODELO`), o botão mostra "Aguarde: preparando X/Y" e não busca. Antes, a busca rodava só nas fichas já preparadas e podia não achar quem estava cadastrado.
- Sem resultado, mostra a semelhança do mais próximo e o corte, para conferência.

## Índice pronto na hora (atualizado)

- As assinaturas ficam guardadas em `biometria`. Ao abrir, o índice é montado com elas em instantes e a busca já fica liberada; só as fotos novas são preparadas depois, em segundo plano, e entram no índice conforme ficam prontas.
- Assinaturas do cálculo anterior (`…-recorte-espelho`) são aceitas (`COMPAT`): mudar só a nota do rosto não obriga a refazer tudo.
- `GMI_RECON.notaRosto(src)`: nota de uma foto para ser a principal (rosto grande, de frente e nítido; 0 sem rosto). Usada na importação.

## Quem pode usar (26/12/2026)

Diretor Operacional e quem ele autorizar em Cadastros ("Reconhecimento facial"), entre os que têm acesso aos Abordados — ROMU, "Abordados (sem ser ROMU)", NIC e gestores. **Não precisa ser da ROMU.** Regras: `reconhecer() = dirOp() || (abordVer() && reconhecimento == true)`.

## Recalibração (26/12/2026, à noite)

Num teste real, duas pessoas diferentes deram distância perto de 0,45 ("88%"), e antes a mesma pessoa tinha dado 0,46. Nesse trecho o modelo do face-api não separa pessoas com segurança (pior com foto noturna, luz forte e pele escura, limitação conhecida desse modelo).
- "Semelhança alta" agora só até **0,38**, com o 2º colocado a pelo menos 0,06 e a 2ª foto de referência da pessoa também perto (≤ 0,42).
- De 0,38 a **0,48**: "Parecido – confira pelo documento". Acima de 0,48 não aparece.
- A porcentagem acompanha o novo corte: 0,38 → 88%, 0,43 → 50%, 0,48 → 12%.
- O aviso de rosto repetido entre fichas usa o mesmo corte (0,38).

## Troca para o SFace (27/12/2026)

O face-api foi substituído pelo **SFace** (reconhecimento, Apache 2.0) com o detector **YuNet** (MIT), ambos do OpenCV Zoo, rodando no aparelho pelo onnxruntime-web (`sface.js`). Os modelos ficam no próprio site, em `modelos/` (com as licenças), e são guardados no aparelho depois do primeiro uso (cerca de 39 MB na primeira vez; use Wi‑Fi).

**Por quê – teste no banco público LFW (1000 pares; Actions do GMI-APP › "Teste dos modelos de reconhecimento facial"):**

| | face-api (antigo) | SFace no código do app |
|---|---|---|
| Achou o rosto | 673 de 1000 pares | 1000 de 1000 |
| Mesma pessoa reconhecida, sem confundir pessoas diferentes | 83% | 97% (confusão de 0,1%) |
| Melhor acerto | 98,7% (só nos pares em que achou o rosto) | 98,7% |
| Tempo por rosto (computador) | — | cerca de 0,1 s |

Versão compacta (int8, 10 MB) testada: acerto igual, mas mais lenta; ficou a completa.

**Como decide agora** (semelhança de cosseno, de −1 a 1; maior = mais parecido; no código, `distância = 1 − semelhança`):
- **"Semelhança alta"**: semelhança ≥ **0,45**, o 1º pelo menos 0,06 à frente do 2º, e a 2ª foto de referência da pessoa também perto;
- **"Parecido – confira pelo documento"**: semelhança ≥ **0,34** (no LFW, nesse corte só 0,1% de pessoas diferentes passam);
- abaixo disso, não aparece. Porcentagem só para leitura: 0,45 → 95%, 0,36 → 50%, 0,30 → 12%.
- Controle de qualidade da foto de busca: detecção ≥ 0,75, rosto ≥ 90 px, de frente, sem corte, nítido. As fotos da busca precisam concordar entre si (semelhança ≥ 0,25).
- O aviso de rosto igual em cadastros diferentes usa o corte da "semelhança alta".

`MODELO` mudou para `sface-2021dec-yunet-2023mar-espelho`: na primeira abertura, o índice dos Abordados é refeito sozinho (as assinaturas antigas não servem para o SFace). Isso demora alguns minutos uma vez; depois fica pronto na hora.

## Rosto de lado e foto pequena (27/12/2026)

Teste no LFW completo (6000 pares; Actions do GMI-APP › "Teste dos modelos", job "lateral"), separando pela posição do rosto ("lado": 0 = de frente, 0,5 = nariz em cima de um olho):

| Busca | Corte 0,34: acerta / confunde | Corte 0,45: acerta / confunde |
|---|---|---|
| de frente | 98,6% / 0,14% | 95,7% / 0% |
| meio de lado (até 0,4) | 98,0% / 0,13% | 95,9% / 0% |
| bem de lado (0,4 a 0,7) | 94,4% / 1,4% | 93,1% / 0% |
| foto ruim (rosto ~64 px, JPEG forte), meio de lado | 97,7% / 0,37% | 91,1% / 0% |

O que mudou:
- A busca aceita rosto **meio de lado** com as regras normais e rosto **bem de lado** com corte mais rigoroso: "parecido" a partir de semelhança 0,40 e "alta" a partir de 0,55, com o aviso "Busca com rosto de lado". **Perfil total** (um olho só) continua recusado.
- Rosto a partir de **60 px** (antes 90). A cabeça inclinada só é recusada acima de ~40°, porque o alinhamento do SFace endireita a cabeça.
- O índice passa a usar também fotos de referência meio de lado ou bem de lado (`descs[].lado`). As fotos recusadas antes só por estarem de lado são tentadas de novo uma vez (`semV: 2`).
- O aviso de rosto igual em cadastros diferentes só usa fotos de frente ou meio de lado.

## Aviso de rosto igual em cadastros diferentes – mais rigoroso (27/12/2026)

Vinham muitos falsos. Agora (`criterio: 2` em `abordadosAlertas`):
- só fotos boas (nota do rosto ≥ 35) e de frente ou meio de lado;
- avisa se a semelhança passa de **0,62** num par de fotos, ou de **0,55** confirmada por um **segundo par com outras fotos** (≥ 0,48);
- os avisos antigos abertos com semelhança abaixo de 0,62 deixam de aparecer (continuam guardados).
- "Pessoas diferentes" pede confirmação. Em "Já conferidos (desfazer)" aparecem os últimos conferidos, com quem e quando, e o botão "Desfazer" (volta para aberto).

## Busca contra todas as fichas: corte pelo "destaque" (27/12/2026)

Problema: uma foto de alguém sem cadastro trazia outra pessoa com "90%". No 1:1 (dois rostos) o corte 0,34 confunde só 0,1% dos pares, mas a busca compara a foto com ~1000 fichas, e algum rosto diferente sempre passa disso.

Teste no LFW (Actions do GMI-APP › "Teste dos modelos", job "um_contra_todos"): galeria de 1500 pessoas; 600 buscas de quem está e 600 de quem não está.
- Quem **não** está: o 1º colocado tem semelhança mediana 0,38 e chega a 0,53; o **destaque** (quantos desvios-padrão o 1º fica acima das outras fichas para aquela foto) fica no máximo em 4,5.
- Quem está: o 1º é a pessoa certa em 98%; destaque mediano 7,1.
- Corte antigo (0,34): mostrava alguém errado em **89%** das buscas de quem não estava.
- **Corte novo:** semelhança ≥ 0,40 (0,45 com rosto bem de lado) **e destaque ≥ 5**: acha 92% de quem está e **0%** de pessoa errada no teste. "Semelhança alta": ≥ 0,50, destaque ≥ 6 e 0,05 à frente do 2º.
- Só o 1º colocado pode aparecer. A porcentagem saiu (enganava); o cartão mostra a semelhança e o destaque. Com menos de 60 fichas no índice, vale só semelhança ≥ 0,55.

## Índice feito no servidor (27/12/2026)

Actions do GMI-APP › "Abordados – índice do reconhecimento facial" roda todo dia às 4h41 com o mesmo `sface.js` (Node + onnxruntime-node + canvas) e as mesmas regras do app: calcula as fotos novas, troca a principal sem rosto, gera os avisos de rosto igual e as miniaturas. Conferência servidor × app em 25 fotos: semelhança média 0,995. Quem abre o reconhecimento já encontra o índice pronto.

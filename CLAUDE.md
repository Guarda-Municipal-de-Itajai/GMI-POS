# GMI-POS – aplicativo da Guarda Municipal de Itajaí

Leia este arquivo inteiro antes de mexer. Responda sempre em português.

Projeto mantido por **três pessoas, cada uma com o seu Claude**: Carlos Eduardo (dono do repositório e do Firebase), João e Ettore. As três podem modificar o app livremente, seguindo as regras abaixo.

## O que é

Páginas estáticas publicadas no GitHub Pages (https://guarda-municipal-de-itajai.github.io/GMI-POS/), com login e banco no Firebase (projeto `gmi-pos`: Auth por e-mail e senha, Firestore). Não há build: o que está na branch `main` é o que está no ar.

| Arquivo | O que é |
|---|---|
| `index.html` | App da viatura: início de turno, POs da OS 135/2026, GPS e trajeto, missões, boletim, normas, cobertura e relatório |
| `central.html` | **Link único** com três áreas (`?modo=`): **Central** (operação: Agora, Ao vivo, Status, Guarnições, POs e Rondas, Ordens de serviço e Normas; o operador só tem esta), **Supervisão** (fiscalização: Agora, Ao vivo, Status, Guarnições e Área do Supervisor) e **Comando** (Agora, Pessoal, Gestão e ROMU). Sem `?modo`, quem tem mais de uma área escolhe na entrada (`escolherArea`, lembra a escolha se marcar). A divisão está em `OPER`/`FISC`/`noModo` e não muda as permissões de cada aba |
| `comando.html` e `supervisao.html` | Atalhos diretos para as áreas Comando e Supervisão (`central.html?modo=…`), para Adm, Comandante, diretores, Coordenação e Supervisão (`GMI.pode(ME,"comandoPainel")`). O operador da Central não entra |
| `instrucao.html` | Instruções 2027: calendário, área do instrutor e avaliações |
| `escala.html` | Minha escala: horários de cada guarda na escala híbrida 24x72 com 12x12x12x60 (ver `ESCALA.md`) |
| `escaladez.js` | Escala mensal no modelo antigo (dezembro de 2026, janeiro de 2027…: 24x72, ECHO/FOX 12h e Reforçada) em Minha escala: plantões do guarda, calendário do mês e "quem trabalha hoje" para gestores. Meses ainda sem publicação continuam a escala de dezembro (mesmas equipes e ciclo; `GMI.projetarEscalas` em `comum.js`). A escala híbrida (Índia, Golf…) **não foi confirmada**: fica escondida dos GMs e fora do fim do plantão e das horas extras (`GMI.ESCALA_HIBRIDA = false`); só o Adm pode abrir para conferir. Nomes só no Firestore (`config/escalaDez`: `json` = dezembro; `meses.AAAA-MM` = meses seguintes), publicados pelo Diretor Administrativo pelo `.json` fora do repositório |
| `composicaodez.js` | Aba "Composição" no modelo de dezembro (ALPHA a DELTA 24h, ECHO e FOX 12h, Reforçada), enquanto a híbrida não for confirmada: edita e publica o mês em `config/escalaDez` e alimenta "Montar pelo plantão" (ver `COMPOSICAO.md`) |
| `ordens.js` | Ordens de serviço: cadastro na Central (aba "Ordens de serviço") e distribuição automática das OS em missões para as guarnições (ver `ORDENS.md`) |
| `guardas.js` | Lista de guardas: aba "Guardas" na Central, importação da planilha, cargo de cada GM, afastamentos (férias, licenças, exoneração) que bloqueiam a escala nas Guarnições, e "Minha ficha" no app (ver `GUARDAS.md`; os dados ficam só no Firestore) |
| `composicao.js` | Composição da escala: aba "Composição" na Central (equipes, duplas e trios, 24x72 ou 12x12x12x60 de cada guarda), publica em Minha escala e cria as guarnições do dia pelo plantão (ver `COMPOSICAO.md`) |
| `horasextras.js` | Horas extras: aba "Horas extras" na Central (vagas, confirmação com mensagem pronta no WhatsApp, planilha de controle) e página `horasextras.html` para o guarda reservar, com as regras de descanso da OS (ver `HORASEXTRAS.md`) |
| `mandado.js` | Mandado de prisão em regime aberto (OS 139/2026): no app, anexa o mandado do BNMP (lido com pdf.js), cola os dados do sistema, foto da pessoa, assinatura na tela e gera o Termo de Compromisso em PDF; na Central, aba "Termos OS 139" (Supervisão, Coordenação, Diretoria e Adm). Dados só no Firestore (`termos139`) |
| `fimplantao.js` | Fim do plantão pela escala: avisa o GM antes e no fim do plantão, pede para encerrar e pausa a localização se ninguém responder em 60 min (ver `FIMPLANTAO.md`) |
| `seguranca.js` | Login em duas etapas do Adm (código do aplicativo autenticador, conferido pelas funções do Firebase e exigido pelas regras) e saída automática por inatividade nas páginas de gestão (ver `SEGURANCA.md`). Carregue nas páginas com login |
| `erros.js` | Registro de erros de todas as páginas (erros de programa, falhas, arquivos que não carregaram, mensagens de erro na tela). Grava em `erros` (sem login ou sem internet, guarda no aparelho). Carregue em toda página nova |
| `errospainel.js` | Central › Comando › "Erros do sistema" (só o Adm): agrupa os erros iguais e marca como resolvido (`errosResolvidos`) |
| `romu.js` | Aba "ROMU" da Central (guarnição da ROMU). Veem: Adm, Coordenação, Diretoria, Supervisão, NIC e os GMs marcados como ROMU (`GMI.pode(ME, "romu")`). Funcionalidades definidas pelo Diretor Operacional |
| `abordados.js` | ROMU › Abordados (também para quem o Adm autorizar em Cadastros, sem ser da ROMU: `users.abordados`): no app, cadastro do abordado (dados colados do sistema, fotos de frente, perfil e tatuagens, GPS, descrição automática conferida pelo GM); na Central, lista, busca e ficha (ver `ABORDADOS.md`). Dados só no Firestore (`abordados`) |
| `externo.html` | Abordados para **forças de segurança externas** (PM, PC, Polícia Penal…): pedido de acesso com termo, espera do aceite do Adm (Central › Cadastros › "Forças de segurança externas", 1 ano) e acesso só aos Abordados (e ao reconhecimento, se o Diretor Operacional marcar). Ver `ABORDADOS.md` |
| `lerprint.js` | Abordados › "Ler de um print da consulta": lê no aparelho (Tesseract.js pelo CDN) o print da consulta de pessoas e preenche nome, CPF, nascimento, sexo e filiação; recorta a foto do print para o GM usar como frente. O print não é guardado (ver `ABORDADOS.md`) |
| `abordadosimport.js` | ROMU › Abordados › Importar do WhatsApp (só o Diretor Operacional): abre no computador o `.zip` exportado do grupo, liga as fotos às mensagens, mostra a lista para conferir e grava só os aprovados. Nada vai para o repositório |
| `ocorrenciasromu.js` | ROMU › Ocorrências (Central): cola o relatório da ROMU, lê os campos no próprio computador, marca os locais no mapa da aba e liga os envolvidos aos Abordados pelo CPF (ver `OCORRENCIAS_ROMU.md`). Dados só no Firestore (`ocorrenciasRomu`) |
| `reconhecimento.js` | ROMU › Reconhecimento facial, **Diretor Operacional e quem ele autorizar em Cadastros, entre os que têm acesso aos Abordados (não precisa ser da ROMU)**: roda no aparelho (SFace, ver `sface.js`) e compara o rosto com as fotos dos Abordados, com controle de qualidade e corte rigoroso (ver `RECONHECIMENTO.md`). Assinaturas só no Firestore (`biometria`, `reconhecimentoLog`) |
| `sface.js` | Motor do reconhecimento facial (desde 27/12/2026): detector YuNet + reconhecimento SFace (OpenCV Zoo) no onnxruntime-web. Modelos em `modelos/`, com as licenças (MIT e Apache 2.0) |
| `funcoes.js` | Central › Gestão › "Funções do sistema" (só o Adm): interruptores para ligar e desligar cada aba da Central e cada botão do app, sem apagar nada (`config/funcoes`; `GMI.ligado()` em `comum.js`). Ver `FUNCOES.md` |
| `novidades.js` | "O que mudou": novidades de cada versão, por público, no app e na Central (uma vez por versão e pelo botão). Ver `FUNCOES.md` |
| `audiencias.js` | Audiências: na Central (Pessoal › Audiências; Adm, Coordenação, Diretoria e Supervisão) cadastra a intimação do guarda com o PDF; no app o guarda recebe aviso no celular (ao cadastrar, ao cancelar e na véspera, funções do GMI-APP), abre o PDF e confirma a ciência. Dados só no Firestore (`audiencias`, PDF em `audiencias/{id}/partes`) |
| `legislacao.js` + `leis/` | Legislação no app: CP, CTB, Drogas, Desarmamento, Contravenções, ECA, Maria da Penha, Abuso de Autoridade e Estatuto das Guardas, busca por palavra (com sinônimos da rua) ou nº do artigo, favoritos, funciona sem internet (Cache do navegador). Texto público do Planalto, gerado pelo Actions do GMI-APP › "Baixar legislação" (branch `leis-dados`); para atualizar, rode o Actions e copie `leis/*.json` |
| `desbloqueio.js` | Entrar com a digital: no lugar do login diário com senha, desbloqueio pela digital/rosto do celular (APK 1.0.68+: plugin nativo; navegador: WebAuthn local). Senha de novo a cada 7 dias. Ligar/desligar em Eu › Entrar com a digital |
| `viatura.js` | Modo "celular da viatura" (aparelho compartilhado, ligado por Supervisão ou acima em Eu › Celular da viatura): aviso no login, sem digital, sai da conta 5 min depois de encerrar o turno e após 30 min sem uso sem turno. Só no aparelho (`gmi_vtrcel`) |
| `agora.js` | Central › "Agora", a tela inicial da Central: números do momento, "Pede ação agora" (os chips da operação + os contadores das abas que a pessoa já vê; operador da Central vê só a operação; celulares desatualizados para Adm e Supervisão) e a situação das viaturas. Recebe os dados do `central.html` (`agCtx`), sem regra nova de permissão |
| `gestaofuncional.js` | Gestão funcional: Central › Pessoal › "Gestão funcional" (Adm, Comandante e diretores administrativo e operacional: `GMI.pode(ME,"gestaoFuncional")`, igual às regras `gfVer`). Ficha funcional de cada guarda (admissão, turma, escolaridade, comportamento e 12 seções de registros), imprimir e PDF. Registro não se apaga: "Retirar (erro)" marca como retirado. Dados só no Firestore (`fichaFuncional/{matricula}` e `registros`) |
| `administrativo.html` | Área administrativa no app (diretores e comando: `GMI.pode(ME,"administrativo")`): trocas de plantão (o Diretor Administrativo aprova), horas extras, audiências, guardas e afastamentos e a escala do mês, no celular. Usa os mesmos módulos da Central; montar a escala continua na Central |
| `abordagem.js` | Registrar abordagem no app: local pelo GPS, motivo, resultado, ligação com as fichas dos Abordados (busca ou reconhecimento facial, para quem tem acesso) e relatório da abordagem. Dados em `abordagens` (sem nomes). Ver `ABORDAGEM.md` |
| `intel.js` | Resultados e inteligência: números do mês sem nomes (`estatPublica/{AAAA-MM}`, calculados pela função `estatMensal` do GMI-APP), no app ("Resultados do mês") e na Central ("Resultados e inteligência": presença × furtos, pontos quentes, sugestão de patrulhamento e boletim mensal em PDF). Ver `INTELIGENCIA.md` |
| `suporte.js` | "Sobre o aplicativo" e "Relatar problema" no app (Eu): o usuário descreve, anexa um print e o diagnóstico do celular vai junto; o Adm responde em Comando › Erros do sistema › Problemas relatados e a resposta aparece no app. Dados só no Firestore (`suporte`) |
| `privacidade.html` | Política de privacidade do app (pública, exigida pela Google Play). Sem login e sem dados de pessoas |
| `sw.js` | App sem internet: guarda as páginas e os arquivos do sistema no aparelho (internet primeiro; cópia só sem sinal ou rede lenta). Não guarda dados. Registrado por `GMI.vigiarVersao`; desliga em Funções do sistema › "Abrir sem internet" (`a:off`) |
| `comum.js` | Funções comuns (Firebase, distâncias, cobertura, mensagens de erro) |
| `estatisticas.js` | Tela de Estatísticas da Central (brasão, indicadores com comparação, abas, filtros por setor/equipe/tipo, painel por setor × furtos, tema claro, relatório PDF e Excel). O Resumo semanal (`comando.js`) usa o mesmo visual (ver `ESTATISTICAS.md`) |
| `setores.js` | Limites dos 5 setores da GMI (SMSP, 15/12/2026; bairros do OpenStreetMap): `GMI_SETORES.doPonto(lat, lon)` e a camada colorida do mapa da Central, com alerta de VTR fora do setor (refazer pelo Actions do GMI-APP › "Montar limites dos setores") |
| `estabelecimentos.js` | Estabelecimentos municipais (escolas, CEIs, saúde, CRAS, prédios…) no mapa da Central e do app, com aviso de proximidade (100 m) no turno; Central › mapa › Gerenciar para conferir, editar e incluir. Dados só no Firestore (`estabelecimentos`), de fontes públicas pelo Actions do GMI-APP (ver `ESTABELECIMENTOS.md`) |
| `dados.js` | Pontos de Observação por setor |
| `config.js` | Identificação do projeto Firebase (pública; a proteção vem do login e das regras) |

Perfis em `users/{uid}.role`, em hierarquia (ver `HIERARQUIA.md`): 1. `comando` (Adm) e `central`; 2. `coordenacao`; 3. `diretoria`; 4. `supervisao` e `nic`; 5. `guarnicao`; além de `pendente` e `inativo`. **Nunca** compare perfis à mão nas páginas: use `GMI.pode()`, `GMI.nivel()` e `GMI.podeGerir()` de `comum.js`.

## Privacidade (o repositório é público)

- **Nunca** pôr no repositório nomes de guardas, a escala, matrículas, e-mails, telefones, dados de ocorrências, vítimas, suspeitos ou adolescentes. Esses dados ficam no Firestore, atrás do login.
- A escala vai pela página (`escala.html`, área da Central), a partir de um `.json` guardado fora do repositório. O `.gitignore` bloqueia `escala*.json`.
- Antes de cada commit, confira o diff procurando nomes.

## Trabalhando em equipe

1. **Sempre começar com `git pull`.** Ao terminar, faça commit e `git push`. Não suba arquivos pelo site do GitHub enquanto houver mudanças locais sem push.
2. **Mudança grande:** crie uma branch e abra um pull request, para os outros verem antes. Correção pequena pode ir direto na `main`.
3. **Nunca forçar push** (`git push --force`) nem reescrever o histórico da `main`.
4. **Avise no WhatsApp** quando for mexer em `central.html` ou `index.html` por muito tempo, para evitar conflito no mesmo arquivo.
5. **Regras do Firestore e configurações do Firebase:** quem tiver acesso ao console muda, e conta para os outros o que mudou.
6. **Teste antes do push.** A `main` vai direto para o ar e é usada pelas viaturas em serviço.
7. **Não apagar** coleções do Firestore, usuários ou arquivos sem combinar.
8. **Função nova:** entra no interruptor (Central › Gestão › Funções do sistema; botão do app vai na lista `APP` do `funcoes.js`) e ganha uma linha em "O que mudou" (`novidades.js`). Ver `FUNCOES.md`.
9. **Ao publicar mudança nas páginas:** aumente `"web"` no `versao.json` e a versão da página (`VERSAO_APP` no `index.html`, `VERSAO_PAG` nas outras), com o mesmo valor (ex.: `2026-12-29a`). Quem estiver com a página antiga aberta vê a faixa "Atualizar agora" (`GMI.vigiarVersao` em `comum.js`). Sem isso, o app do Android, que fica aberto por dias, não pega a versão nova.
11. **Versão de teste e publicação às 4h (desde 30/12/2026):** mudança que não é urgente vai para a branch **`teste`**, nunca direto na `main`. O GitHub copia a `teste` para `…/GMI-POS/teste/` (Actions › "Versão de teste"), que o Adm abre no celular em Eu › Versão de teste (ou no computador, `…/teste/central.html`). Todo dia às **4h** o Actions › "Publicar atualizações (4h)" junta a `teste` na `main` se os testes das telas passarem. **Correção urgente** (quebra o serviço) vai direto na `main` e depois `git merge main` na `teste`. Não mexa na pasta `teste/` da `main` à mão.
10. **Testes automáticos:** a cada push o GitHub roda `testes/fumaca.py` (Actions › "Testes das telas"): abre as páginas com um Firebase simulado e usuários fictícios e avisa se aparecer erro ou versão diferente. Rode antes do push: `python3 testes/fumaca.py` (precisa do Playwright). Só dados fictícios nos testes.

## Escala (`escala.html`)

- **De onde vem a lógica:** é a mesma do simulador e do app "Minha Escala GM", que estão na pasta do projeto da escala (`~/Escala-GM-Itajai`, fora deste repositório).
- **Como a página é gerada:** a partir de `../app-escala/index.html`, por `../gerar_escala_html.py` (rode `python3 gerar_escala_html.py` na pasta do projeto da escala). Se mudar a lógica aqui direto, avise para o app antigo e o simulador serem atualizados também.
- **Mudar a escala** (equipes, duplas, horários, quem entra ou sai) é decisão do comando: o Claude propõe e não aplica sozinho.
- **Duplas que nunca se separam:** a lista está no `CLAUDE.md` do projeto da escala.

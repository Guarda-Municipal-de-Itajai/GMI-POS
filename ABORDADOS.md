# ROMU › Abordados

Cadastro de pessoas abordadas pela ROMU: dados copiados do sistema, fotos do rosto (frente e perfil) e das tatuagens, local da abordagem pelo GPS, descrição das tatuagens e do rosto (para retrato falado).

## Quem usa

- **Cadastram e consultam:** Adm, Coordenação, Diretoria, Supervisão, **NIC** (inteligência) e os GMs marcados como **ROMU**. O Adm faz a marcação na Central › Cadastros › "ROMU (Abordados)".
- **Não veem:** Central e os GMs sem a marcação.
- Nas páginas, use `GMI.pode(u, "abordados")` e `GMI.pode(u, "romu")` (aba ROMU), definidos em `comum.js`. Nas regras, a função é `abordVer()`.

## Onde aparece

- **App da viatura:** botão "Abordados · ROMU" no início, com ou sem turno. Ele abre a lista com busca e o botão "+ Novo abordado".
- **Central:** aba ROMU › Abordados. Tem "+ Novo abordado", para cadastros que já existem: o local e a data da abordagem são digitados, sem GPS, e o endereço pode ser procurado no mapa; a foto de frente é opcional (sem ela a pessoa não entra no reconhecimento facial). A abordagem fica marcada `origem: "central"`, com `quando` = data informada. A aba também tem lista, busca por nome, alcunha, CPF ou texto da tatuagem, e ficha com fotos, abordagens e correção das descrições.

## Como funciona o cadastro

1. O GM cola os dados copiados do sistema e toca em "Ler". Os rótulos reconhecidos são: Nome, Sexo, Data de Nascimento, Local de Nascimento, Filiações, RG, CPF e Alcunha / Nome Falso. Ele confere os campos e corrige o que precisar.
2. Tira as fotos: frente (obrigatória), perfil e uma foto por tatuagem, com a parte do corpo. As fotos são reduzidas no aparelho (até 1100 px).
3. O GPS marca o local, com o endereço pelo OpenStreetMap.
4. "Gerar descrição" chama a função `abordadoDescrever`, que usa o Gemini da Vertex AI na região de São Paulo. A função devolve um texto sugerido para cada tatuagem e para o rosto. As fotos não ficam guardadas na função. Limite: 80 pedidos por dia por pessoa (`iaUso`).
5. O GM confere, corrige, marca "Conferi" e salva. Sem a IA, ele escreve a descrição à mão.
6. Se o CPF já estiver cadastrado, a abordagem nova, as fotos novas e as tatuagens novas entram na mesma ficha (`nAbordagens` sobe).

## Importar do WhatsApp (grupo Abordados)

Central › ROMU › Abordados › "Importar do WhatsApp" (`abordadosimport.js`). Só o Diretor Operacional, por enquanto (`GMI.pode(ME, "reconhecimentoAutorizar")`).

1. Exporte o grupo no WhatsApp com **"Anexar mídia"** e passe o `.zip` para o computador.
2. Escolha o `.zip`. A página abre o arquivo **no próprio computador**, aos pedaços: funciona com centenas de MB e nada é enviado nesse passo.
3. Leitura:
   - formatos do iPhone e do Android;
   - qualificação do sistema (rótulos em linhas separadas) ou texto livre ("Nome da mãe:", "Data nascimento:", "Natural de…", "CPF", "vulgo", "Abordado no/na…");
   - fotos ligadas à mensagem com os dados e às mensagens só com foto até 3 min antes ou depois;
   - mesma pessoa no mesmo dia (CPF ou nome) é juntada.
4. **Conferir**:
   - a lista vem em páginas de 30, com filtros (com foto, sem foto, já cadastrados, marcados);
   - dá para corrigir os campos e escolher a foto de frente (tocando nela);
   - dá para desmarcar o que não for cadastro.
5. **"Gravar os marcados"**:
   - cada pessoa vira uma ficha, ou uma nova abordagem na ficha que já existe (mesmo CPF; sem CPF, mesmo nome);
   - a mesma pessoa mencionada de novo na importação entra como outra abordagem da mesma ficha;
   - na abordagem ficam `origem: "whatsapp"`, `quando` (hora da mensagem), quem enviou, local e o texto da mensagem;
   - até 4 fotos, reduzidas a 1100 px.

## Observações

Campo livre no cadastro (app e Central) e na ficha, para comportamento, veículos, com quem anda e locais (`observacoes`, até 4.000 caracteres). Num novo cadastro de quem já existe, o texto novo é somado ao anterior, com a data. A busca da lista também procura nas observações (a partir de 4 letras).

## Abordados juntos

Desde 29/12/2026 nada é ligado sozinho. Ao salvar uma abordagem, o sistema procura quem foi abordado até 20 minutos antes ou depois e a até 100 metros (`JUNTO_MIN` e `JUNTO_M` em `abordados.js`; sem GPS, o mesmo endereço digitado) e pergunta ao GM quem estava junto, com nada marcado de início. Pessoas ligadas no mesmo "Registrar abordagem" (`abordagem.js`) ficam juntas ("mesma abordagem"). Na ficha, "Não estavam juntos" desfaz o vínculo nas duas fichas. Os vínculos antigos, feitos automaticamente (60 min e 300 m), aparecem como "ligado automaticamente – confira".
- O vínculo fica gravado nas duas fichas (`junto[]`: id, nome, quando, local, latitude e longitude, VTR).
- Na ficha, a seção "Abordado junto com" mostra essas pessoas e também os outros envolvidos das mesmas Ocorrências ROMU.
- Tocar no nome abre a ficha da outra pessoa.

## Dados (só no Firestore, nunca no repositório)

| Coleção | O que guarda | Quem altera |
|---|---|---|
| `abordados/{id}` | dados pessoais, `nomeBusca`, `rosto` (e `rostoIA`, o texto sugerido), `tatuagens[]` (foto, local, descrição e `descricaoIA`), `fotos.frente` e `fotos.perfil`, `ultima`, `nAbordagens` | criação e correção por quem usa; ninguém apaga; `criadoPor` e `criadoEm` são travados |
| `abordados/{id}/fotos/{f}` | foto em JPEG (dataURL) e tipo (frente, perfil ou tatuagem) | só criação |
| `abordados/{id}/abordagens/{a}` | quando (hora do servidor), GM, VTR, turno, latitude e longitude, endereço | só criação |
| `abordadosAcessos/{x}` | quem abriu a ficha, cadastrou ou corrigiu | só criação; leitura pelo grupo Comando |
| `iaUso/{uid}` | contador diário da descrição automática | só as funções |

**Prazo de guarda (LGPD):** ainda não definido pelo Comando.

**Repositório público:** este arquivo e `abordados.js` têm só o código. Nomes, fotos, descrições e locais ficam no Firestore. Nos testes, use apenas pessoas fictícias.

## Para ligar a descrição automática

No console do Google Cloud do projeto `gmi-pos`, ative a "Vertex AI API" (`aiplatform.googleapis.com`). A função já está publicada (GMI-APP, `firebase/functions/index.js`). O diagnóstico "IA (Vertex AI) ligada?" do GMI-APP confere se está ativa.

## Foto principal (a melhor fica na frente)

- **Nota da imagem** (`GMI_ABORD.notaFoto`, 0 a 100): nitidez, luz, contraste e resolução, calculada no aparelho. Fica gravada na foto (`nota`).
- **Nota do rosto** (reconhecimento facial, `q` na `biometria`): confiança da detecção, tamanho do rosto, rosto de frente, cabeça reta e nitidez. Tem preferência sobre a nota da imagem.
- No cadastro novo de quem já tem ficha e na importação do WhatsApp, a foto nova só vira a principal se for melhor; a outra vai para `fotosAnteriores`.
- Ao preparar o índice, o reconhecimento troca a principal pela foto de melhor rosto (quando a diferença é clara).
- Na ficha, "Outras fotos do rosto" mostra todas e o botão **Tornar principal**. A escolha à mão (`fotosPrincipalManual`) não é desfeita pela troca automática.

## Nome sem o rótulo "Nome:"

- A ficha copiada do sistema muitas vezes começa com o nome direto, sem "Nome:". O leitor (`GMI_ABORD.ler`, usado no colar do app/Central e na importação) pega a primeira linha antes dos rótulos (Sexo, CPF, Filiações…) que pareça um nome: 2 a 8 palavras, sem números, em MAIÚSCULAS ou Iniciais Maiúsculas (conectivos de/da/do/dos/das/e minúsculos; antes dos rótulos aceita uma palavra minúscula).
- Linhas com marcador ("* Nome:", "- CPF:") também são lidas. O que vier grudado no nome (Sexo, Masculino, CPF, RG…) é retirado (`limpaNome`).
- Importação repetida: cada mensagem importada fica marcada na ficha (`importWA`); importar o mesmo arquivo de novo não duplica a abordagem.

## Importação: melhor foto e prints de tela

Depois de ler o arquivo, a importação escolhe em segundo plano a melhor foto de cada cadastro com mais de uma foto (nota do rosto; `GMI_ABORD.pareceTela` detecta print de tela — fundo liso/branco e texto — e manda para o fim). A escolha automática é respeitada ao gravar; tocar em outra foto continua trocando à mão.

## Nova abordagem numa ficha que já existe

- Na ficha (app e Central) e em cada resultado do reconhecimento facial há o botão **+ Nova abordagem**: abre o cadastro já com os dados da pessoa, para acrescentar local (GPS ou digitado), observações, descrição e fotos novas. A foto de frente não é obrigatória nesse caso.
- Fotos repetidas são descartadas (`fotoHashes` na ficha: dHash 8x8 de cada foto; diferença ≤ 4 bits = mesma foto) — no cadastro, na ficha ("Tirar/Anexar foto") e na importação do WhatsApp.
- A Cloud Function `abordadosPodar` (GMI-APP) roda quando a biometria da ficha é recalculada: ficam as 5 melhores fotos do rosto (nota do rosto), mais a principal, o perfil e as fotos de tatuagem; o resto vai para `lixeiraAbordados` (restaurável) e é apagado.

## Autorização dos Abordados separada da ROMU (26/12/2026)

- Em Cadastros, o Adm marca **"Abordados (sem ser ROMU)"** (`users.abordados = true`) para quem pode cadastrar e consultar Abordados sem ser da ROMU. O GM recebe o aviso de nova permissão.
- Quem tem só essa autorização vê o botão Abordados no app e, na Central, a aba com os Abordados — **sem** as Ocorrências da ROMU e sem o reconhecimento facial.
- Regras: `abordVer()` aceita `abordados == true`; as Ocorrências usam `romuVer()` (gestores, NIC e ROMU). A função da descrição automática aceita a autorização.
- "ROMU (Abordados e Ocorrências)" continua dando tudo da ROMU.

## Cadastro feito depois da abordagem (27/12/2026)

Para quem fotografa na abordagem e cadastra depois, com calma:
- **Fotos:** cada foto (frente, perfil, tatuagem) tem dois botões: 📷 abre a câmera; 🖼 escolhe da galeria (tatuagens: várias de uma vez).
- **Local:** "📍 Localização automática" (padrão, GPS do aparelho) ou "✍ Digitar o endereço" (com "Procurar no mapa"; sem achar, fica só o texto). A abordagem grava `localDigitado: true`.
- **Data e hora:** opcional; em branco = agora. Preenchida, a abordagem grava `quando` e `posterior: true`, e a ficha mostra "cadastrada depois, em …". Só a hora = hoje naquela hora; data no futuro é recusada.

## Ler de um print da consulta de pessoas (27/12/2026)

No passo "1. Cole os dados…", o botão **📄 Ler de um print da consulta** abre um print (captura de tela) da consulta de pessoas de outro sistema e preenche os campos.
- Lido **no próprio aparelho** pelo `lerprint.js` (Tesseract.js 5, Apache 2.0, pelo jsDelivr; cerca de 6 MB na primeira vez). O print **não é enviado nem guardado**: só os campos conferidos pelo GM entram no cadastro.
- Campos: Nome, CPF, Data de nascimento, Sexo, Filiação (1 e 2, mãe e pai), RG e Alcunha, quando aparecem. Layout esperado: rótulo em cima e valor embaixo, em uma ou duas colunas. "UF/Município" vai para as Observações (não se sabe se é naturalidade ou residência).
- Preenche só o que achou (não apaga o que já estava digitado) e procura a ficha pelo CPF.
- **Foto do print:** se o print tiver a foto da pessoa, ela é recortada e aparece com "Usar como foto de frente" / "Não usar". Serve para o reconhecimento facial.
- A leitura pode errar letra ou número: o GM confere antes de salvar.
- Testes só com print fictício. Parte pura testável: `GMI_LERPRINT.montar(segmentos)`.

## Retirar foto errada e conferência das fotos (27/12/2026)

- **Retirar foto (só o Adm):** cada foto da ficha (principal, perfil, outras e tatuagens) tem "🗑 Retirar foto", com motivo. A função `abordadoFotoRemover` (GMI-APP) confere o Adm e as duas etapas, guarda a foto em `lixeiraAbordados` (quem, quando, motivo; dá para recuperar), tira da ficha, dos hashes e da biometria. Se era a principal, a melhor das que ficaram assume. Fica registrado em `abordadosAcessos` (`foto_retirada`). Permissão: `GMI.pode(u, "abordadosFotoRetirar")`.
- **Conferência automática (todo dia, 5h17):** Actions do GMI-APP › "Abordados – conferir fotos", a partir das assinaturas do reconhecimento (só fichas já no SFace):
  - **rosto diferente:** foto que não se parece com nenhuma outra da mesma ficha (semelhança < 0,22);
  - **sexo trocado:** classificador aprendido com as próprias fichas (validação cruzada); marca quando a chance do sexo contrário passa de 92%.
- Resultado em `abordadosConferir/{ficha}`. Na Central (Abordados), o painel "⚠ Fotos para conferir" mostra a foto, a ficha e o motivo, com "Está certo" (não volta) e, para o Adm, "Retirar foto". A ficha mostra o aviso embaixo da foto. Veem: quem usa o reconhecimento e o Adm (regras).

## Forças de segurança externas (27/12/2026)

Policiais de outras forças (Polícia Militar, Civil, Penal, PRF, PF, Guarda de outro município…) podem usar os Abordados.
- **Pedido:** página `externo.html` (link "Sou de outra força de segurança" no login do app). O policial informa nome completo, força, matrícula/RE, unidade, telefone, e-mail e senha, e aceita o termo de responsabilidade (LGPD). A conta nasce `pendente` com `externo: true`.
- **Aceite (só o Adm):** Central › Pessoal › Cadastros › "Forças de segurança externas". O Adm confere a pessoa e toca em "Aceitar (1 ano)": `role: "externo"`, `abordados: true`, `externoAte` = hoje + 1 ano. Depois: "Renovar (1 ano)", "Desativar" (`inativo`). O Diretor Operacional marca "Reconhecimento facial" na mesma linha.
- **O que o externo faz:** consulta e cadastra abordados e abordagens (a abordagem grava `externo: true` e `forca`, e a ficha mostra a força). Não vê ocorrências da ROMU nem nada do app da viatura ou da Central. Se entrar pelo app da GMI, vai direto para `externo.html`. Sai sozinho após 30 min parado.
- **Regras:** `externo()` = perfil `externo` + marca `externo` + `externoAte` no futuro; entra em `abordVer()`. A conta externa não pode ser transformada em guarnição nem por Supervisão nem pelo Adm (regra própria: só `externo` ou `inativo`, validade de até ~1 ano). Ninguém se cadastra já com `romu`, `abordados`, `reconhecimento`, `ensino`, `funcao` ou validade.
- No código: `GMI.externoValido(u)`, `GMI.FORCAS`.

## Ajustes de 27/12/2026 (manhã)

- **Foto principal:** a foto de frente da abordagem mais recente passa a ser a principal (a aparência muda), a não ser que esteja ruim (nota < 35 ou print de tela) ou que a principal tenha sido escolhida à mão. Antes a nova era comparada com a nota do reconhecimento da antiga (outra escala) e quase nunca entrava. O reconhecimento só troca a principal se ela for bem pior que a melhor (q > 1,5 × q atual + 8).
- **Data e hora:** as barras e os dois-pontos entram sozinhos enquanto o GM digita (o teclado numérico do celular não tem "/" nem ":"); também aceita só os números (26122026, 2130).
- **Abordado junto com:** botão "+ Ligar pessoa abordada junto" na ficha (procura pelo nome ou CPF e liga as duas fichas, `junto[].manual: true`, "ligado à mão"). Quem for citado pelo nome nas Observações e tiver cadastro aparece como sugestão, com o botão "Ligar" (nome com 3 palavras ou mais inteiro no texto, ou 2 palavras se só uma ficha tiver esse nome). Nada é ligado sozinho pelo texto, para não ligar homônimos.

## Leitura mais limpa (27/12/2026)

- **Leitura dos dados colados/importados:** rótulos do sistema que vinham grudados no valor de outro campo ("Masculino Estado Civil Solteiro", "PORTO ALEGRE-RS Grau de Instrução…", "… Data da Primeira Entrada …", "BARBA Profissão …") agora cortam o valor (`corta()` em `abordados.js`). Sexo vira "Masculino"/"Feminino".
- **Importar do WhatsApp:** mensagem cujo "nome" não parece de pessoa (veículo apreendido, aviso, apreensão, com números ou uma palavra só) fica desmarcada, com o aviso. A foto principal segue a regra da mais recente.
- **Arrumação da base já gravada:** Actions do GMI-APP › "Abordados – arrumar" (`diag/abordados-arrumar.mjs`). Em modo relatório só conta; em modo aplicar mescla duplicados (mesmo CPF, ou nome + nascimento) na ficha mais antiga, com a duplicada inteira em `lixeiraAbordados`, limpa os campos com rótulo grudado e manda nomes que não parecem de pessoa para "Fotos para conferir".

## Nome social (27/12/2026)

Campo `nomeSocial` (pessoa trans ou travesti, se usar): no cadastro, em "Corrigir dados pessoais" e lido do texto colado ("Nome Social"). Aparece na lista ao lado do nome e na ficha, e entra na busca (`nomeBusca`). O campo sexo continua seguindo o documento.

## Retirar ficha (Adm, 27/12/2026)

Na ficha, "🗑 Retirar ficha (erro)"; no painel "Para conferir", "🗑 Retirar ficha" nos avisos de nome. Pede motivo e confirmação. A função `abordadoFichaRemover` (GMI-APP; Adm com as duas etapas) guarda ficha, abordagens, fotos e biometria em `lixeiraAbordados` e registra em `abordadosAcessos` (`ficha_retirada`).

## Alcunha só com o apelido (27/12/2026)

A importação jogava no campo "Alcunha / nome falso" informação da abordagem. Agora `limpaAlcunha()` deixa só o apelido de verdade (1º trecho curto, sem frase nem "Não informado"/"Nome falso"); o texto original vai para as Observações ("Da importação (campo alcunha): …"). A base foi limpa pelo Actions do GMI-APP › "Abordados – limpar alcunhas": 542 de 585 alcunhas (380 ficaram vazias, 162 encurtadas), com o texto original levado para as Observações em 540.

## Juntar fichas (Adm, 27/12/2026)

Na ficha, "🔗 Juntar com outra ficha": procura a outra ficha (nome ou CPF), confirma o nome que fica (sugere o mais completo) e chama a função `abordadoJuntar` (GMI-APP; Adm com as duas etapas). A ficha aberta recebe abordagens, fotos, biometria, campos vazios, "abordado junto" e ocorrências; a outra vai inteira para `lixeiraAbordados`. Não junta fichas com CPF diferentes.

## Miniaturas e uso sem internet (27/12/2026)

- **Miniatura** da foto principal na própria ficha (`mini`, 96×120 JPEG, ~5 KB; `miniFid` = foto de onde veio): a lista mostra na hora, sem baixar a foto grande. Feita todo dia pelo Actions do GMI-APP (índice do reconhecimento) e na hora em "Tornar principal".
- **Sem internet:** a lista e a busca já ficam guardadas no aparelho (cópia do banco). O botão "📥 Guardar para usar sem internet" guarda também as abordagens de cada ficha. Sem sinal, a ficha mostra a miniatura no lugar da foto principal; as outras fotos só com internet.

## Fotos no Storage (27/12/2026)

As fotos dos Abordados passam a ficar no Firebase Storage (`abordados/{ficha}/{foto}.jpg`, região São Paulo). O documento da foto guarda `path` no lugar de `img`. O app grava e baixa pelo login (`GMI.FOTOS` em `comum.js`: REST do Storage com o token do usuário), **sem link público**; as regras do Storage (GMI-APP `firebase/storage.rules`, com testes) liberam as mesmas pessoas dos Abordados (Adm, Coordenação, Diretoria, Supervisão, NIC, ROMU/autorizados e externos aceitos), só criação de imagem até 3 MB, sem sobrescrever nem apagar. Sem internet, a foto nova fica no banco (`img`) como antes. Foto antiga com `img` continua valendo. Migração: Actions do GMI-APP › "Fotos – levar para o Storage" (copiar → `path` com o `img` mantido; tirar-do-banco → apaga o `img` só quando o arquivo confere, com OK do Diretor Operacional).
- **Sem internet:** o cadastro fica guardado no aparelho (fila do banco, que sobrevive a fechar o app) e sobe sozinho quando a conexão volta, com as fotos dentro do documento (`img`). Todo dia o Actions "Fotos – levar para o Storage" copia essas fotos para o Storage.

## Informações criminais de SC (28/12/2026)

Na ficha, "Colar relatório do SISP": o GM ou a Central cola a consulta da pessoa no SISP e o app lê os registros (APF, BO, TC…). Também dá para colar no cadastro novo e na nova abordagem (seção "Informações criminais (SC)", opcional): vai junto ao salvar e, na ficha que já existe, entram só os registros novos (o que já consta não duplica, nem na ficha nem no cadastro).
Ficam guardados só os registros em que a pessoa da consulta aparece como **autor, suspeito ou conduzido**: data, tipo e fatos
(o enquadramento legal vira o nome do crime, ex.: "Furto (CP art. 155)"). Não são guardados nomes de vítimas, testemunhas ou
outros envolvidos, nem os registros como vítima ou comunicante. Registros como **adolescente** ficam de fora (ECA, art. 143).
Se o nome do relatório não parece o da ficha, o app avisa antes de salvar. Fica só no Firestore, em `abordados/{id}.sisp`.

No cadastro do abordado, a data e a hora já vêm preenchidas com o momento do cadastro; o GM altera se a abordagem foi antes.

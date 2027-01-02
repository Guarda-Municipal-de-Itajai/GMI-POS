/* GMI – "O que mudou": novidades do sistema, mostradas uma vez a cada versão (no app e na Central) e sempre que a pessoa
   tocar em "O que mudou". Cada item diz para quem é: todos, quem tem os Abordados, gestores (Central) ou o Adm.
   Para uma versão nova: acrescente um bloco NO INÍCIO de NOV (id novo, maior que o anterior). Sem nomes nem dados pessoais. */
(function () {
  "use strict";
  const NOV = [
    { id: 202760, data: "janeiro de 2027", titulo: "Atestado: conferir antes de enviar", itens: [
      ["todos", "Enviar atestado: antes de enviar, o app mostra o arquivo escolhido e a data da falta. Confira e marque \"Conferi\" para enviar. Assim não vai foto errada nem atestado de outro dia."],
      ["gestor", "Faltas e atestados: \"Devolver para reenvio\" quando o arquivo não é o atestado (o prazo não muda); a Central mostra quando o guarda conferiu o arquivo antes de enviar."],
    ] },
    { id: 202759, data: "janeiro de 2027", titulo: "Apontamentos e elogios", itens: [
      ["gestor", "Supervisão e Comando › Pessoal › Apontamentos: registre a orientação dada ao guarda (ou a guarnição inteira), com quem conversou. O sistema mostra a reincidência em 12 meses e, no 3º do mesmo tipo, sugere a Comunicação Disciplinar, numerada e pronta para imprimir e encaminhar à Corregedoria."],
      ["gestor", "No Histórico, o botão \"Apontar\" abre o apontamento da guarnição já com o tempo a mais de alimentação (J4)."],
      ["todos", "Eu › Apontamentos e elogios: veja os registros da Supervisão sobre o seu serviço e os elogios. Dê ciência (não significa concordar) e, se quiser, escreva sua manifestação."],
    ] },
    { id: 202758, data: "janeiro de 2027", titulo: "Centro de Ensino (CEFOR-GMI)", itens: [
      ["gestor", "Comando › Centro de Ensino: painel, Instruções, Cursos obrigatórios, Cadastro de instrutores, monitores e conteudistas, Plano anual, Registro acadêmico e Encargos de ensino (LC 538/2026). Altera o Diretor Acadêmico de Ensino e o Adm; Comandante e diretores veem."],
      ["gestor", "Registro acadêmico soma as 80 h anuais de qualificação de cada guarda; encargos de ensino pedem o atesto do Diretor e de outro servidor, nenhum deles o beneficiário."],
    ] },
    { id: 202757, data: "janeiro de 2027", titulo: "Diretor de Ensino é função", itens: [
      ["gestor", "Cadastros › Função no Comando: agora tem \"Diretor de Ensino\" (administra as Instruções). A marcação separada de Diretor de Ensino saiu."],
    ] },
    { id: 202756, data: "janeiro de 2027", titulo: "Área do Diretor Administrativo", itens: [
      ["gestor", "Menu › Área do Dir. Adm: Painel, Trocas de plantão, Audiências, Faltas e atestados, Gestão funcional, Plano de férias e Frequência num grupo só. Veem: Adm, Comandante e diretores; alteram: só o Diretor Administrativo e o Adm."],
    ] },
    { id: 202755, data: "janeiro de 2027", titulo: "Relatório do dia da guarnição", itens: [
      ["gestor", "Histórico › Relatório (em cada viatura): tempo a mais de almoço e de janta, outras pausas acima do limite, base, paradas fora de PO, POs e a linha do tempo dos status, para imprimir ou salvar em PDF."],
    ] },
    { id: 202754, data: "janeiro de 2027", titulo: "Diretoria Administrativa: férias, frequência e promoção", itens: [
      ["gestor", "Pessoal › Plano de férias: até 3 períodos e 30 dias por guarda, limite por equipe com aviso de conflito, calendário e lançamento nos afastamentos."],
      ["gestor", "Pessoal › Frequência: folha mensal de cada guarda (escala, faltas, afastamentos, trocas e horas extras) para imprimir e assinar."],
      ["gestor", "Gestão funcional › Promoção e tempo de serviço: requisitos da LC 274/2014, Ficha de Conceito e prévia do Formulário de Avaliação (arts. 51, 58 e 61)."],
    ] },
    { id: 202753, data: "janeiro de 2027", titulo: "Área do Diretor Administrativo", itens: [
      ["gestor", "Central › Pessoal › Área do Dir. Adm: atestados a conferir, faltas sem atestado, perícia a enviar, trocas de plantão a aprovar, afastados hoje, audiências da semana e ficha funcional, num painel só."],
    ] },
    { id: 202752, data: "janeiro de 2027", titulo: "Confirmar várias horas extras", itens: [
      ["gestor", "Horas extras: marque várias reservas (ou \"Confirmar as N deste guarda\") e confirme de uma vez; cada guarda recebe uma mensagem só no WhatsApp com todas as dele."],
    ] },
    { id: 202751, data: "janeiro de 2027", titulo: "Ficha do abordado em PDF", itens: [
      ["gestor", "Abordados › ficha › 📄 PDF: baixa a ficha com as fotos (frente, perfil e tatuagens), dados, SISP, observações, abordagens e ocorrências. Documento restrito, com o nome de quem gerou; o download fica registrado."],
    ] },
    { id: 202750, data: "janeiro de 2027", titulo: "Extras do mês", itens: [
      ["gestor", "Central › Operação › Extras do mês: calendário com as horas extras confirmadas de cada dia (horário, GM, local e missão), para a Central e a Supervisão."],
      ["gestor", "Supervisão: Escala (Composição) e Horas extras no menu Pessoal."],
    ] },
    { id: 202749, data: "janeiro de 2027", titulo: "Relatório de disparo", itens: [
      ["todos", "Relatório de disparo de arma de fogo no app (Início › Relatório de disparo): a mesma ficha de papel, com local pelo GPS, marcação no desenho do corpo, assinatura e PDF. Se a arma for da sua cautela, o uso já vai para a Supervisão conferir."],
      ["gestor", "Central › Reserva de armamento › Disparos: lista dos relatórios, ficha, PDF, impressão e \"Conferido\"."],
    ] },
    { id: 202748, data: "dezembro de 2026", titulo: "Minha ficha", itens: [
      ["todos", "Minha ficha: algum dado errado? Agora o aviso orienta a procurar a Supervisão para corrigir."],
    ] },
    { id: 202747, data: "dezembro de 2026", titulo: "GPS desligado", itens: [
      ["todos", "Se a localização do celular estiver desligada durante o turno, o app avisa no celular com som a cada 15 minutos até a viatura voltar a aparecer no mapa."],
      ["gestor", "Central: chip \"GPS do celular desligado\" no alto, aviso com as instruções no cartão da viatura e alerta com som (e notificação do navegador) quando uma viatura em serviço fica sem posição."],
    ] },
    { id: 202746, data: "dezembro de 2026", titulo: "Troca de equipe no meio do mês", itens: [
      ["gestor", "Escala: o guarda pode trocar de equipe no meio do mês (até tal dia numa equipe, a partir de tal dia na outra). Minha escala, o fim do plantão, as horas extras e Montar pelo plantão seguem as datas; na Composição aparece \"até\" e \"a partir de\" ao lado do nome."],
    ] },
    { id: 202745, data: "dezembro de 2026", titulo: "Meu serviço e o efeito do patrulhamento", itens: [
      ["todos", "Meu serviço no mês (Início e Eu): seus turnos, horas, km, pontos de observação, rondas e abordagens nos turnos em que você esteve na guarnição, comparados ao mês anterior. Só você vê esta tela."],
      ["todos", "Resultados do mês: novo quadro O efeito do patrulhamento, com a presença da Guarda e os furtos e roubos de cada setor comparados ao mês anterior."],
      ["todos", "Como funciona o app (Eu › Ajuda e conta): quatro telas curtas sobre para que serve o aplicativo, o que é gravado (localização só no turno), o que você ganha e onde pedir ajuda. Aparecem sozinhas no primeiro acesso."],
      ["gestor", "Erros do sistema: revisão semanal automática. Toda segunda às 7h43 o Adm recebe no celular o resumo dos erros em aberto da semana, que também aparece no alto da aba Erros do sistema."],
    ] },
    { id: 202744, data: "dezembro de 2026", titulo: "Visual oficial da Guarda", itens: [
      ["todos", "Visual oficial: as telas de entrada do aplicativo, da Central e das demais páginas mostram o brasão, Guarda Municipal de Itajaí, Prefeitura de Itajaí e Secretaria Municipal de Segurança Pública, com a versão e a política de privacidade. O nome GMI saiu dos títulos, e a aba do navegador ganhou o brasão."],
      ["gestor", "Documentos impressos e PDF (guarnições, rondas, relatório estatístico, instruções, abordagem, indicadores, ficha funcional e lista de antiguidade) com o mesmo cabeçalho oficial: brasão, Prefeitura, Secretaria e Guarda, e rodapé com data e quem gerou."],
    ] },
    { id: 202743, data: "dezembro de 2026", titulo: "Cursos pela ficha funcional", itens: [
      ["gestor", "Cursos: a aba Cursos obrigatórios saiu do menu. Os cursos passam a ser lançados na ficha funcional (Gestão funcional › Cursos), agora com Válido até: entram nos vencimentos da ficha e aparecem em Meus cursos no app do GM, com o aviso antes de vencer."],
    ] },
    { id: 202742, data: "dezembro de 2026", titulo: "Horas extras em calendário", itens: [
      ["gestor", "Contingencial pela lista: se alguém recusa ou não responde, a vaga passa sozinha para o próximo da lista que pode fazer (24 h para aceitar). Quando a lista acaba, as vagas que sobram abrem na hora para todos, com aviso no celular."],
      ["todos", "Horas extras: as vagas agora aparecem em calendário. Cada dia mostra o horário e as vagas livres; toque no dia para ver a missão, quem já está e reservar (ou desistir). Para a lista antiga, use Ver em lista."],
    ] },
    { id: 202741, data: "dezembro de 2026", titulo: "Cursos na ficha funcional", itens: [
      ["gestor", "Gestão funcional: a seção Cursos da ficha mostra também os cursos obrigatórios lançados em Comando › Cursos obrigatórios, com a validade; curso vencido ou vencendo entra nos Vencimentos da ficha."],
    ] },
    { id: 202740, data: "dezembro de 2026", titulo: "Passagens por um local", itens: [
      ["gestor", "Estatísticas › Passagens por um local: marque um ponto no mapa, escolha o raio e os dias e veja quantas guarnições passaram ali, em que dia e horário, quanto tempo ficaram, e as rotas desenhadas no mapa (o trecho de cada passagem ou a rota completa do turno)."],
    ] },
    { id: 202738, data: "dezembro de 2026", titulo: "WhatsApp e NGA atualizada", itens: [
      ["gestor", "Faltas e atestados: depois de lançar o afastamento, o botão Enviar à perícia médica baixa o atestado com o nome do guarda e abre o e-mail para periciamedica@itajai.sc.gov.br já preenchido (nome completo, matrícula, data e dias). Anexe e envie pela conta da Guarda; fica registrado quem enviou e quando."],
      ["todos", "Informe seu WhatsApp (Eu › Meu WhatsApp ou no cartão do Início): as confirmações de hora extra e outros avisos da Supervisão vão para esse número."],
      ["todos", "NGA 002/2026 atualizada em 30/12 (Normas e ordens): a escolha, o aceite, a confirmação e a desistência das horas extras passam a ser só pelo aplicativo."],
      ["gestor", "Horas extras: o botão WhatsApp da confirmação usa primeiro o número que o GM informou no app; sem ele, o telefone funcional."],
    ] },
    { id: 202737, data: "dezembro de 2026", titulo: "Ficha funcional mais completa", itens: [
      ["gestor", "Gestão funcional › Lançar exames em lote: toxicológico, avaliação psicológica ou TAF de vários guardas de uma vez, colando a lista da planilha (matrícula ou nome; resultado; data; código). Com a data, o vencimento de 12 meses é calculado."],
      ["gestor", "Ficha funcional: mudanças de perfil, função no Comando, Direção de Ensino, cargo e equipe na escala passam a ser registradas sozinhas em Atos de designação."],
      ["gestor", "Estatísticas: queda de GPS de um turno que passou da meia-noite conta só dentro do horário desse turno."],
    ] },
    { id: 202736, data: "dezembro de 2026", titulo: "Aviso do Boletim no celular", itens: [
      ["todos", "O que mudou: depois de ler, durante 7 dias aparece no Início o botão \"O que mudou nesta versão\" para rever. Tocar fora da janela só fecha: o que você não leu aparece de novo."],
      ["todos", "Boletim: quando o Comando publica o boletim da semana ou um extraordinário, o celular avisa. Abra e dê ciente."],
    ] },
    { id: 202734, data: "dezembro de 2026", titulo: "Contingencial pela lista de pontuação", itens: [
      ["gestor", "Contingencial: o NIC (Inteligência) não concorre. Quem tem o cargo NIC fica de fora da reserva pela lista, não consegue reservar pelo app e vai para o fim da ordem de confirmação."],
      ["gestor", "Horas extras: a vaga contingencial pode trazer a lista de pontuação. O botão Conferir a escala e reservar pela lista reserva as vagas para os primeiros que a escala permite (só quem fez hora extra; empate pela antiguidade). Cada GM tem 24 h para aceitar no app; sem resposta ou recusa, as vagas abrem para os demais, pela antiguidade."],
      ["todos", "Horas extras: quando uma vaga contingencial for reservada para você pela lista de pontuação, aparece no alto da tela Horas extras com Aceito e Não quero. Você tem 24 h para responder."],
    ] },
    { id: 202733, data: "dezembro de 2026", titulo: "Legislação sempre em dia", itens: [
      ["gestor", "Escala: nome escrito com uma letra diferente (ex.: RICETI e RICETTI) agora é reconhecido pelo nome mais próximo, em Minha escala, no fim do plantão e nos conflitos das horas extras."],
      ["todos", "Legislação: o texto das leis passa a ser conferido toda semana no Planalto. Se alguma lei mudou, o app atualiza sozinho e mostra a data da última atualização."],
    ] },
    { id: 202732, data: "dezembro de 2026", titulo: "Dados pessoais na ficha e novos afastamentos", itens: [
      ["gestor", "Gestão funcional: cada ficha tem agora os Dados pessoais (nome completo, nascimento, CPF, RG, porte, CNH, filiação, endereço e telefones), só para o comando e os diretores. Não saem na impressão nem no PDF."],
      ["gestor", "Afastamentos: novos tipos licença maternidade, licença paternidade, licença luto (nojo) e licença matrimônio (gala)."],
    ] },
    { id: 202731, data: "dezembro de 2026", titulo: "Indicadores de furtos e roubos e entrada às 07h", itens: [
      ["gestor", "Composição da escala (24x72): nova marcação 07h para o guarda que entra às 07h sem ser inspetor ou COI. Minha escala, o fim do plantão e as horas extras passam a usar esse horário."],
      ["gestor", "Furtos e roubos: no alto da aba, os indicadores mensais da planilha de ocorrências (agosto a novembro de 2026), com comparativo por mês, bairros (e o setor de cada um), itens levados, vias, horário, tipo de local e o comparativo 2026 × 2025. Os próximos meses entram do mesmo jeito."],
    ] },
    { id: 202730, data: "dezembro de 2026", titulo: "Faltas ao serviço e atestados", itens: [
      ["gestor", "Nova aba Faltas e atestados (Supervisão e Comando › Pessoal): a Supervisão registra o GM que não compareceu ao serviço. O GM recebe um aviso e tem 48 h para mandar o atestado. O Diretor Administrativo recebe os avisos, abre o atestado, o sistema lê dias, CID, início, médico e CRM, e ele confere e lança o afastamento, que aparece na ficha funcional. Sem atestado em 48 h, o Diretor Administrativo decide: lançar a falta na ficha ou justificar. O atestado e o CID só são vistos pelo Diretor Administrativo, o Comandante e o Adm."],
    ] },
    { id: 202729, data: "dezembro de 2026", titulo: "Supervisor temporário", itens: [
      ["gestor", "Cadastros: a Diretoria (ou acima) pode pôr um GM da Guarnição como Supervisor temporário por até 90 dias, com o motivo. Ele fica com as funções da Supervisão e volta a Guarnição sozinho no fim do prazo (ou antes, em Encerrar agora). A designação e o fim ficam registrados na ficha funcional."],
    ] },
    { id: 202728, data: "dezembro de 2026", titulo: "APK do mês: GPS que se recupera sozinho", itens: [
      ["todos", "Novo: Cadastrar operação, na tela Início. Escreva a operação e o local; o horário já vem com 15 min e você muda (30 min, 1 h, 2 h…). O app coloca a VTR em J13, gera a mensagem do grupo e põe no relatório do turno. Na tela Início, finalize a operação quando acabar ou estenda o horário (+15 min, +30 min, +1 h, +2 h)."],
      ["todos", "Botão Encerrar serviço também no quadro do Fim do plantão, na tela Início."],
      ["todos", "PO em outro local: agora você escolhe o horário de início e de fim (vem 15 min) e aceita nomes curtos (ex.: CIS)."],
      ["todos", "Criar cadastro: o e-mail é pedido duas vezes e, se tiver erro de digitação comum (gmial.com, gmail.coma…), o app pergunta se você quis dizer o certo."],
      ["adm", "Cadastros › Corrigir e-mail: troca o e-mail do login e da ficha de quem cadastrou errado, sem criar outro cadastro (a pessoa mantém a senha)."],
      ["todos", "Horas extras: quando as vagas forem liberadas, o celular avisa (notificação); um toque abre a tela para escolher."],
      ["gestor", "Horas extras: cada reserva mostra quando o GM escolheu, em que fase da NGA e em que ordem de pedido; a planilha ganhou a coluna Escolheu em."],
      ["gestor", "Horas extras: trocas de plantão aceitas ou aprovadas entram na conferência. Hora extra que passa a conflitar com a escala vai sozinha para a Supervisão analisar (quadro vermelho na aba Horas extras e em Pede ação agora); o guarda não precisa avisar."],
      ["gestor", "Cadastros: cadastro pendente com a matrícula ou o nome de quem já tem cadastro ativo aparece como DUPLICADO e não pode ser aprovado (só marcado Inativo)."],
      ["adm", "Funções do sistema › Aviso de APK novo: desligue a faixa amarela nos meses sem APK novo (nos talonários quem instala é a central de aparelhos)."],
      ["adm", "APK 1.0.81: se o Android fechar o GMI, o celular religa o GPS sozinho; depois de reiniciar o celular no meio do turno, o GPS volta sem abrir o app; no Celular da viatura ligado no carregador, a tela fica acesa."],
    ] },
    { id: 202727, data: "dezembro de 2026", titulo: "Roteiro do dia na Central", itens: [
      ["gestor", "Central › Ao vivo: no cartão de cada viatura, o botão Roteiro do dia abre o roteiro da guarnição (só leitura), com a atividade prevista para agora e as próximas pausas J4 e J12. Minimize para deixar na barra de baixo e alternar entre as viaturas."],
      ["gestor", "Horas extras: as vagas podem ficar prontas e aguardando liberação. Na aba Horas extras, o gestor libera na hora ou marca dia e hora; os guardas só veem e reservam depois disso, e as fases da NGA contam da liberação."],
      ["gestor", "Saiu o botão \"Encerrar como teste\": os testes agora são feitos na versão de teste."],
    ] },
    { id: 202726, data: "dezembro de 2026", titulo: "Relatar problema e Sobre o aplicativo", itens: [
      ["todos", "Novo em Eu › Relatar problema: conte o que aconteceu e, se quiser, anexe um print. O diagnóstico do celular vai junto, e a resposta da equipe técnica aparece no próprio app."],
      ["todos", "Novo em Eu › Sobre o aplicativo: versão, base legal (Estatuto das Guardas e NGA 002/2026), suporte e a política de privacidade."],
      ["todos", "Ao encerrar o turno sem nenhuma abordagem registrada, o app lembra de registrar as que foram feitas, para entrarem no relatório."],
      ["todos", "O menu Eu ficou organizado em grupos: Serviço de hoje, Minha vida funcional e Ajuda e conta (este abre ao tocar). Supervisão para cima vê também o grupo Gestão."],
      ["adm", "Os problemas relatados chegam em Comando › Erros do sistema, com o print e o diagnóstico, para responder e marcar como resolvido."],
    ] },
    { id: 202725, data: "dezembro de 2026", titulo: "Abordados juntos só com confirmação", itens: [
      ["abordados", "Abordados: o app não liga mais sozinho quem foi abordado na mesma rua em horário próximo. Ao salvar, ele mostra quem foi abordado perto (até 20 min e 100 m) e você marca só quem estava junto. Na ficha, o botão \"Não estavam juntos\" desfaz um vínculo errado nas duas fichas."]
    ] },
    { id: 202724, data: "dezembro de 2026", titulo: "Registrar abordagem", itens: [
      ["todos", "Novo botão Registrar abordagem: o local e a hora vêm do GPS; informe o que foi abordado, quantas pessoas, o motivo (fundada suspeita) e o resultado. O relatório da abordagem sai pronto, e ela entra no relatório do turno."],
      ["abordados", "Quem tem acesso aos Abordados liga a pessoa à abordagem pela busca (nome, alcunha ou CPF) ou pelo reconhecimento facial, e a abordagem entra na ficha dela."],
      ["gestor", "Central › Resultados e inteligência: lista das abordagens do mês e os pontos no mapa."]
    ] },
    { id: 202723, data: "dezembro de 2026", titulo: "Resultados do mês", itens: [
      ["todos", "Novo: Resultados do mês (Início › Apoio). O que a Guarda fez no mês, todos juntos e sem nomes: horas de patrulhamento, km, pontos de observação, rondas, abordagens e atendimentos, comparados com o mês anterior, e o mapa de onde as viaturas estiveram."],
      ["gestor", "Central › Resultados e inteligência: presença da GMI × furtos e roubos no mapa, pontos quentes dos últimos 90 dias com dia e horário de pico e sugestão de patrulhamento, e o boletim mensal em PDF para o Comando e a Prefeitura."]
    ] },
    { id: 202722, data: "dezembro de 2026", titulo: "Sua privacidade e Meu turno", itens: [
      ["todos", "Eu › Sua privacidade: o que o app coleta (a localização só com o turno aberto, nunca na folga), quem vê e a lista de quem consultou o trajeto dos seus turnos na Central."],
      ["todos", "Ao encerrar o serviço, o resumo \"Meu turno\": horas de serviço, km, POs e missões, rondas e abordagens."],
      ["gestor", "Toda consulta ao trajeto de um turno pelo Histórico ou pelas Estatísticas fica registrada e o guarda vê quem consultou."]
    ] },
    { id: 202721, data: "dezembro de 2026", titulo: "Central dentro do app", itens: [
      ["gestor", "No app, o botão da Central abre a Supervisão (ou a Central, para o operador) por cima do app, sem sair dele. \"‹ Minha guarnição\" volta para a viatura."]
    ] },
    { id: 202720, data: "dezembro de 2026", titulo: "Novo status: J13 Em operação", itens: [
      ["todos", "Status J13 – Em operação: ao escolher, escreva qual é a operação (ex.: Operação Verão). A Central vê o nome da operação ao lado do status."]
    ] },
    { id: 202719, data: "dezembro de 2026", titulo: "Área da Supervisão mais direta", itens: [
      ["gestor", "Na área Supervisão, as telas da antiga Área do Supervisor estão direto no menu, em grupos (Acompanhar o turno, Material e viaturas, Documentos), sem a tela intermediária. O Agora traz atalhos da Supervisão."],
      ["gestor", "Telas que não usam o mapa (Pessoal, Gestão, Viaturas, Armamento, Almoxarifado, Boletim, Termos) abrem em tela cheia, sem o mapa ocupando metade da tela."]
    ] },
    { id: 202718, data: "dezembro de 2026", titulo: "Exonerados em lista à parte", itens: [
      ["gestor", "Guardas e Gestão funcional: os exonerados saíram da lista principal e ficam numa lista própria (link \"exonerado(s) em lista à parte\")."],
      ["gestor", "Lista de antiguidade sem buracos: exonerados e quem não está na lista de guardas ficam fora, e a numeração vai de 1 até o último, refeita sozinha quando alguém é exonerado."]
    ] },
    { id: 202717, data: "dezembro de 2026", titulo: "Relatório mensal e audiências repetidas", itens: [
      ["gestor", "Relatório mensal: no dia 1º o Comando recebe o aviso e o relatório do mês passado (comparado com o mês anterior, com PDF) aparece no Agora e em Resumo e relatório."],
      ["gestor", "Audiências: se o fórum mandar a mesma intimação de novo (mesmo processo, dia e hora), o sistema avisa e não cadastra repetido; só inclui os guardas que ainda não estavam nela."]
    ] },
    { id: 202716, data: "dezembro de 2026", titulo: "Abre sem internet", itens: [
      ["todos", "O app fica guardado no celular: sem sinal, ele abre normalmente e o que for registrado vai para a Central quando a internet voltar. Com internet, sempre pega a versão mais nova."]
    ] },
    { id: 202715, data: "dezembro de 2026", titulo: "Escala e gestão funcional", itens: [
      ["todos", "Tela inicial: fora do plantão, o app mostra o próximo plantão e a próxima hora extra confirmada, com quanto tempo falta."],
      ["gestor", "Gestão funcional: foto do guarda, anexo em PDF em cada registro (portaria, laudo, certificado) e vencimentos (toxicológico, psicológico e TAF valem 12 meses; qualificação até a validade). Quem vence em até 60 dias ou já venceu aparece na lista, na ficha e no Agora."]
    ] },
    { id: 202714, data: "dezembro de 2026", titulo: "Central mais rápida", itens: [
      ["gestor", "Escolha de área com contadores: cada cartão (Central, Supervisão, Comando) mostra o que está pendente antes de entrar."],
      ["gestor", "Busca (Ctrl+K) agora acha também guardas (abre a ficha funcional) e abordados pelo nome ou CPF (só para quem tem acesso)."],
      ["gestor", "Atalhos de teclado: G e depois a letra (A Agora, M Mapa, U Guarnições, S Status, F Frota, E Escala…). A tecla ? mostra todos."],
      ["gestor", "Mapa em outra janela: botão no topo da Central e da Supervisão abre só o mapa ao vivo, para a TV ou o segundo monitor."]
    ] },
    { id: 202713, data: "dezembro de 2026", titulo: "Audiências pelo PDF", itens: [
      ["gestor", "Audiências: ao anexar o ofício do eproc em PDF, o sistema preenche sozinho a data, a hora, a vara, o local, o número do processo, os guardas intimados e o ID e a senha da videoconferência. É só conferir e cadastrar."]
    ] },
    { id: 202712, data: "dezembro de 2026", titulo: "Central, Supervisão e Comando", itens: [
      ["gestor", "Central em três áreas, num link só: depois de entrar, quem tem mais de uma escolhe Central (operação), Supervisão (fiscalização: mapa e localização das viaturas, status, guarnições e Área do Supervisor) ou Comando (Pessoal, Gestão e ROMU). Dá para marcar para abrir direto na mesma área. O botão Trocar de área, no topo, volta à escolha. O operador da Central entra direto na Central."]
    ] },
    { id: 202711, data: "dezembro de 2026", titulo: "Antiguidade", itens: [
      ["gestor", "Lista de antiguidade: o comando e os diretores importam a lista (PDF da planilha ou texto) em Gestão funcional › Lista de antiguidade. Ela desempata a classificação das horas extras contingenciais e aparece na ficha de cada guarda."]
    ] },
    { id: 202710, data: "dezembro de 2026", titulo: "Check-up do celular", itens: [
      ["todos", "Check-up do celular: logo depois de iniciar o serviço, o app do Android confere localização ligada, \"permitir o tempo todo\", notificações, bateria sem restrição e economia de energia. Se faltar algo, mostra o que corrigir com um botão. Também em Eu › Diagnóstico › Fazer o check-up."],
      ["gestor", "Agora: aparece a VTR cujo celular ficou com pendência no check-up, com o que falta."],
      ["todos", "Base: o app só pergunta o que a guarnição veio fazer depois de 3 minutos dentro da base. Quem só passa na frente não recebe mais o aviso; o tempo na base continua contando desde a chegada."]
    ] },
    { id: 202709, data: "dezembro de 2026", titulo: "Frota", itens: [
      ["gestor", "Viaturas (Área do Supervisor) de cara nova: tela cheia com os números da frota (em uso, em manutenção, avarias abertas, diário a verificar, lavação vencida), abas, um cartão por viatura com busca e filtro de situação, e a ficha da viatura abrindo ao lado."]
    ] },
    { id: 202708, data: "dezembro de 2026", titulo: "Agora", itens: [
      ["gestor", "Central: nova tela inicial \"Agora\", com os números do momento, o que pede ação (do mais urgente ao menos) e a situação de cada viatura. Cada um vê só os avisos do que já tem acesso; o operador da Central vê só a operação. O mapa ao vivo está logo abaixo, no menu."]
    ] },
    { id: 202707, data: "dezembro de 2026", titulo: "Passar o comando", itens: [
      ["todos", "Passar o comando: o comandante que sai mais cedo vai em Eu › Relatório › Passar o comando, escolhe quem assume e fala o código de 6 números. O colega toca em Assumir o comando no app dele, digita o código e o serviço continua no celular dele (trajeto, POs, missões e relatório), sem encerrar."],
      ["todos", "Serviço encerrado: a tela inicial agora mostra todos os botões logo abaixo do aviso de encerramento."]
    ] },
    { id: 202706, data: "janeiro de 2027", titulo: "Tela inicial nova", itens: [
      ["todos", "Tela inicial nova: ícones grandes, 4 por linha, fáceis de tocar com uma mão. O que pede atenção agora aparece em “Acesso rápido”."],
      ["todos", "Modo noturno: toque na lua no alto da tela para usar o fundo escuro à noite (toque no sol para voltar)."],
      ["todos", "Audiências: as intimações para audiência chegam no app, com aviso no celular e o PDF da intimação. Toque em “Confirmar ciência”. Na véspera chega outro aviso."],
      ["todos", "Legislação: Código Penal, CTB, Lei de Drogas, Estatuto do Desarmamento, Contravenções, ECA, Maria da Penha, Abuso de Autoridade e Estatuto das Guardas, com busca por palavra ou artigo. Funciona sem internet."],
      ["todos", "Entrar com a digital: em vez de digitar a senha todo dia, toque na digital (ou use o rosto do celular). A senha volta a ser pedida a cada 7 dias. Ligue em Eu › Entrar com a digital (no aplicativo, depois de atualizar)."],
      ["todos", "SOS mais rápido: agora basta segurar o botão SOS por 2 segundos."],
      ["gestor", "Mapa da Central: clique na viatura e toque em “Compartilhar no WhatsApp”. Quem receber abre a posição no Google Maps ou no Mapas do iPhone."],
      ["gestor", "Gestão funcional (Central › Pessoal, para o comando e os diretores): ficha funcional de cada guarda, com comportamento, formação, cursos, qualificações, portarias, exames, afastamentos, designações, elogios e punições; imprimir e PDF."],
      ["gestor", "Área administrativa no app (diretores e comando): trocas de plantão, horas extras, audiências, afastamentos e a escala do mês, no celular. Fica no primeiro botão da tela inicial."],
      ["gestor", "Celular da viatura: no celular que fica na viatura, a Supervisão liga Eu › Celular da viatura. Cada GM entra com a própria conta, a digital fica desligada e o app sai da conta sozinho 5 min depois de encerrar o turno (ou após 30 min sem uso, sem turno)."],
      ["gestor", "Central › Pessoal › Audiências: cadastre a intimação do guarda (com o PDF) e acompanhe quem já confirmou a ciência."]
    ] },
    { id: 202701, data: "janeiro de 2027", titulo: "Sistema organizado para 2027", itens: [
      ["todos", "Menu mais enxuto: as funções que não estão em uso foram escondidas. Se precisar de alguma, fale com a Diretoria."],
      ["todos", "Manuais novos: “Primeiro turno no app”, “Supervisão na Central” e “Acesso externo”, com a Diretoria."],
      ["todos", "Diário de bordo: viatura recebida suja agora é registrada como alteração para a Supervisão, e dá para anexar até 3 fotos da sujeira. Entregue a viatura em condições para a próxima guarnição (NGA, art. 62)."],
      ["abordados", "Abordados: a foto pode vir da câmera ou da galeria."],
      ["abordados", "Abordados: localização automática pelo GPS ou digitada, e cadastro feito depois da abordagem, com a data e a hora em que ela aconteceu."],
      ["abordados", "Abordados: “Ler de um print da consulta” preenche nome, CPF, nascimento, sexo e filiação. Confira sempre antes de salvar."],
      ["abordados", "Abordados: toque na foto para ver grande. Sem internet, o cadastro fica guardado no aparelho e sobe sozinho quando a conexão voltar."],
      ["abordados", "Abordados: campo de nome social e ligação de quem foi abordado junto."],
      ["gestor", "Central: o menu agora fica em grupos (Operação, Pessoal e Gestão). Toque no título do grupo para recolher ou abrir."],
      ["gestor", "Diário de bordo: todo item com problema ou observação relatado pelo motorista vira aviso para a Supervisão, que marca se precisa de correção (Viaturas › Diário de bordo)."],
      ["gestor", "Central › Cadastros: pedidos de acesso de policiais de outras forças (PM, PC, Polícia Penal…), aceitos pelo Adm por 1 ano."],
      ["adm", "Gestão › Funções do sistema: ligue e desligue cada aba da Central e cada botão do app, sem apagar nada."],
      ["adm", "Abordados: juntar fichas da mesma pessoa, retirar ficha ou foto feita por erro (vão para a lixeira por 90 dias) e conferir os avisos de rosto em duplicidade."],
      ["adm", "Login em duas etapas: “Lembrar este aparelho por 24 horas”."]
    ] }
  ];
  const CHAVE = "gmi_nov_visto", CHAVE2 = "gmi_nov_ult";
  /* a última leitura das novidades (para o GM rever depois): { de, ate, em } */
  function ultLeitura() { try { const x = JSON.parse(localStorage.getItem(CHAVE2) || "null"); return x && x.ate ? x : null; } catch (_) { return null; } }
  /* há novidades lidas nos últimos 7 dias? (o Início mostra o atalho "O que mudou") */
  function recente() { const u = ultLeitura(); return !!u && Date.now() - u.em < 7 * 864e5; }
  function paraMim(q, U) {
    if (q === "todos") return true;
    if (!U) return false;
    if (q === "abordados") return GMI.pode(U, "abordados");
    if (q === "gestor") return GMI.pode(U, "central");
    if (q === "adm") return U.role === "comando";
    return false;
  }
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function blocos(U, todos) {
    return NOV.map(b => ({ ...b, itens: b.itens.filter(([q]) => paraMim(q, U)).map(x => x[1]) })).filter(b => b.itens.length).slice(0, todos ? 99 : 1);
  }
  function abrir(U, o) {
    o = o || {}; const T = blocos(U, true); if (!T.length) return;
    /* só o que a pessoa ainda não leu; sem nada novo, a última novidade e o botão para ver as anteriores */
    /* 30/12/2026: sem nada novo, mostra de novo o que a pessoa leu da última vez (não só a última novidade) */
    const v = visto(), u = ultLeitura(), novos = v ? T.filter(b => b.id > v) : T.slice(0, 1), relidos = u ? T.filter(b => b.id > u.de && b.id <= u.ate) : [];
    const B = o.tudo ? T : (novos.length ? novos : relidos.length ? relidos : T.slice(0, 1)), mais = !o.tudo && B.length < T.length;
    let ov = document.getElementById("novOv"); if (ov) ov.remove();
    ov = document.createElement("div"); ov.id = "novOv";
    ov.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,10,40,.55);display:flex;align-items:center;justify-content:center;padding:16px";
    const escuro = !!o.escuro;
    ov.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="novT" style="max-width:520px;width:100%;max-height:86vh;overflow:auto;border-radius:18px;padding:18px 18px 14px;background:${escuro ? "#0f1b3d" : "#fff"};color:${escuro ? "#e6ecff" : "#0b1533"};box-shadow:0 10px 40px rgba(0,0,0,.35);font-family:inherit">
      <div style="font-size:12px;font-weight:800;letter-spacing:.06em;color:${escuro ? "#F2C200" : "#001A67"}">O QUE MUDOU</div>
      ${B.map((b, i) => `<h2 id="${i ? "" : "novT"}" style="margin:6px 0 2px;font-size:19px">${esc(b.titulo)}</h2><div style="font-size:12.5px;opacity:.7;margin-bottom:6px">${esc(b.data)}</div>
        <ul style="margin:0 0 12px;padding-left:20px;line-height:1.45;font-size:14.5px">${b.itens.map(t => `<li style="margin:5px 0">${esc(t)}</li>`).join("")}</ul>`).join('<hr style="border:0;border-top:1px solid rgba(127,127,127,.25);margin:10px 0">')}
      ${mais ? `<button type="button" id="novMais" style="width:100%;padding:10px;margin-bottom:8px;border:1px solid rgba(127,127,127,.4);border-radius:12px;background:none;color:inherit;font-weight:700">Ver novidades anteriores</button>` : ""}
      <button type="button" id="novOk" style="width:100%;padding:12px;border:0;border-radius:12px;background:#001A67;color:#fff;font-weight:700;font-size:15px">Entendi</button></div>`;
    document.body.appendChild(ov);
    const fecha = () => { try { if (novos.length && !o.tudo) localStorage.setItem(CHAVE2, JSON.stringify({ de: v, ate: NOV[0].id, em: Date.now() })); localStorage.setItem(CHAVE, String(NOV[0].id)); } catch (_) { } ov.remove(); };
    ov.querySelector("#novOk").onclick = fecha;
    const bm = ov.querySelector("#novMais"); if (bm) bm.onclick = () => abrir(U, { ...o, tudo: true }); ov.addEventListener("click", e => { if (e.target === ov) ov.remove(); });   // tocar fora só fecha: o que não foi lido volta na próxima vez
  }
  /* mostra sozinho uma vez por versão (o "Entendi" grava a versão vista neste aparelho) */
  function visto() { try { return parseInt(localStorage.getItem(CHAVE) || "0", 10) || 0; } catch (_) { return 0; } }
  function talvez(U, o) {
    const v = visto();
    if (v >= NOV[0].id) return false;
    if (!blocos(U, true).some(b => b.id > v)) { try { localStorage.setItem(CHAVE, String(NOV[0].id)); } catch (_) { } return false; }
    /* espera as outras janelas da entrada (duas etapas do Adm, avisos de permissão) fecharem antes de abrir */
    const ocupado = () => [...document.querySelectorAll("#segM, .segM, #mAuth.on, .modal.on, [role=dialog]")].some(e => e.id !== "novOv" && e.getClientRects().length > 0 && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden");
    let n = 0; const tenta = () => { if (ocupado() && n++ < 200) { setTimeout(tenta, 1500); return; } abrir(U, o); };
    setTimeout(tenta, (o && o.espera) || 1200); return true;
  }
  window.GMI_NOV = { NOV, abrir, talvez, blocos, recente };
})();

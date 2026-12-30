# Resultados e inteligência

Números do mês **sem nomes**, para a tropa e para o Comando (desde 29/12/2026).

- **Cálculo:** função `estatMensal` do GMI-APP (todo dia às 4h17; nos dias 1 a 3 também fecha o mês anterior) e `estatAtualizar` (botão "Atualizar agora" na Central, para Comando e Supervisão). Grava `estatPublica/{AAAA-MM}`; todos os usuários ativos leem, ninguém grava pelo app (regras).
- **Conteúdo:** turnos, horas, km, POs cumpridos, abordagens, rondas, atendimentos (J2), operações (J13), SOS e furtos/roubos lançados; POs e rondas por setor; **presença** = minutos de viatura por quadra de ~280 m (`cel` = 0,0025°), somando o tempo entre pontos seguidos da trilha (máx. 2 min); **furtos** = ocorrências da Central (aba Furtos e roubos) agrupadas na mesma quadra; **pontos quentes** = quadras com 2 ou mais casos nos últimos 90 dias, com dia e faixa de pico e a presença da GMI ali nos últimos 30 dias. Turnos e eventos marcados como teste ficam fora.
- **Telas (`intel.js`):** app › Apoio › "Resultados do mês" (`a:resu`) e Central › Gestão (e Supervisão › Acompanhar o turno) › "Resultados e inteligência" (`c:intel`), com mapa, pontos quentes com sugestão de patrulhamento e "Boletim mensal (PDF)".
- **Privacidade:** nenhum nome, matrícula ou viatura nos números; o mapa mostra quadras, não trajetos. O trajeto bruto continua com prazo de 6 meses (função `prazoTrilha`).
- **Depende de:** furtos e roubos lançados na Central com o local no mapa. Sem eles, o mapa mostra só a presença.

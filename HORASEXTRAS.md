# Horas extras (`horasextras.js`, `horasextras.html`)

Cadastro de vagas de hora extra, reserva pelos guardas, confirmação pela Supervisão e planilha de controle para os diretores.

## Como funciona

1. **Vagas (Central, aba "Horas extras", grupo Pessoal):** Supervisão, Diretoria, Coordenação e Adm/Central (`GMI.podeHE`, o mesmo grupo do "Montar pelo plantão"; o NIC não) abrem a vaga com:
   - dia;
   - início e fim (fim menor que o início = termina no dia seguinte; no máximo 12h);
   - missão;
   - onde se apresentar;
   - número de vagas.

   Dá para pôr ou tirar vagas e cancelar a vaga.
2. **Reserva (app, menu Eu → "Horas extras", ou `horasextras.html`):**
   - O guarda vê as vagas abertas e reserva.
   - Cada reserva (pendente ou confirmada) ocupa uma vaga. Quando acabam, a vaga some para os outros.
   - A reserva é feita em transação, para duas pessoas não pegarem a última vaga.
   - O guarda pode desistir até o início.
3. **Confirmação (Central):** a Supervisão (ou acima) confirma ou recusa, com motivo.
   - Ao confirmar, aparece o botão **"Enviar confirmação no WhatsApp"**. Ele abre a mensagem pronta (data, horário, local de apresentação e missão) para o **telefone funcional** do guarda, que vem da lista de guardas.
   - O app não envia SMS nem WhatsApp sozinho: isso exigiria um servidor e um serviço pago.
   - O guarda também vê a situação em "Minhas horas extras".
4. **Planilha de controle (Central):** "Baixar planilha (Excel)" do mês. Traz:
   - todas as vagas e reservas, com situação e quem confirmou;
   - o total confirmado por GM, com a margem até 60h.

   É um CSV com ponto e vírgula, que abre direto no Excel. É baixada na Central e enviada aos diretores (eles também a baixam, pela mesma aba).

## No app Android (GMI.apk)

O APK é um WebView que abre o site, então tudo já vem do site: o guarda entra por Eu → Horas extras, e o gestor pelo atalho "Central de Operações" → Horas extras. Duas diferenças, porque o WebView não abre nova janela nem baixa arquivo (`GMI_HE.NATIVO` detecta o app pelo Capacitor):
- **Confirmação no WhatsApp:** o link abre na mesma janela, e o Android passa a mensagem para o WhatsApp do celular.
- **Planilha:** no app não aparece "Baixar". Há "Ver na tela" (a mesma planilha, em tabela) e "Enviar resumo no WhatsApp" (total por GM, para os diretores). O arquivo para o Excel sai pela Central no computador.

Não é preciso gerar um APK novo.

## Regras (o app barra na reserva e na confirmação)

Da OS da hora extra:
- **Antes do plantão:** no mínimo **11h** entre o fim da hora extra e o início do plantão.
- **Depois do plantão:** no mínimo **6h** entre o fim do plantão e o início da hora extra.

E também:
- não pode coincidir com o plantão ordinário nem com outra hora extra do mesmo guarda;
- até **60h** de hora extra por mês (regra da escala híbrida), somando as pendentes e as confirmadas;
- na confirmação, a Central também barra quem está afastado na data (férias, licença etc., de `guardas.js`).

Os plantões vêm da escala publicada (`config/escala`), pelo nome do guarda na escala:
- o nome salvo em "Minha escala", ou o nome de guerra da ficha ligada;
- 24x72: das 06h ou 08h às 06h ou 08h do dia seguinte;
- 12x12x12x60: das 13h à 01h.

Se o nome não estiver na escala (administrativo, por exemplo), o app avisa que o descanso não pôde ser conferido e não barra.

A OS fala do plantão de 24h; o app aplica as mesmas 11h e 6h ao plantão da 12x12x12x60. As regras ficam em `GMI_HE.REGRAS` (`antes`, `depois`, `limiteMes`).

## Dados

- Coleção nova **`horasextras`**, um documento por vaga:
  - `data`, `inicio`, `fim`, `vagas`, `missao`, `local`, `obs`;
  - `cancelada`, `criadoPor`, `criadoPorUid`, `criadoEm`;
  - `res`, um mapa `{ uid: { mat, nome, nomeEscala, status, t, por, em, motivo } }`.
- `status` pode ser `pendente`, `confirmada`, `recusada` ou `desistiu`.
- Nenhum nome fica no repositório.

## Regras do Firestore

Juntar às regras atuais (funções em `HIERARQUIA.md`). **Não substitua as regras inteiras.**

```
match /horasextras/{id} {
  allow read: if aprovado();
  // vagas: Supervisão para cima (não o NIC)
  allow create, delete: if direcao() || perfil() == 'supervisao';
  allow update: if direcao() || perfil() == 'supervisao'
    // o guarda só mexe na própria reserva: entra como pendente ou desiste
    || (aprovado()
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['res'])
        && request.resource.data.res.diff(resource.data.get('res', {})).affectedKeys().hasOnly([request.auth.uid])
        && request.resource.data.res[request.auth.uid].status in ['pendente', 'desistiu']);
}
```

A contagem de vagas e as regras de descanso são conferidas pela página (com transação). As regras do Firestore só garantem que cada guarda mexe apenas na própria reserva.

## Testes

Com o Firebase simulado: 24 testes das regras (descanso de 11h e 6h, 24x72 das 06h e das 08h, 12x12x12x60, hora extra que vira a noite, limite de 60h, vagas, link do WhatsApp, planilha) e o fluxo completo:
- a Supervisão abre vagas;
- o guarda reserva (a vaga que fere as 6h aparece barrada);
- a vaga de 1 lugar fica lotada;
- a Supervisão confirma (sai o link do WhatsApp) e recusa outra com motivo;
- o guarda vê "Confirmada" e "Recusada";
- a planilha sai com os totais;
- o NIC não vê a aba e a Diretoria vê.

# Controle de Gastos no WhatsApp (Google Sheets + Gemini AI)

Bot simples e de custo **R$ 0** para registrar gastos de um casal em um grupo do WhatsApp, salvando tudo em uma planilha do Google Sheets.

## 1. Configuracao

1. Coloque o arquivo JSON da Service Account (baixado do GCP) na raiz do projeto com o nome `credentials.json`.
2. Copie `.env.example` para `.env`:
   - `SPREADSHEET_ID`: copie o ID da URL da sua planilha (`https://docs.google.com/spreadsheets/d/SEU_ID_AQUI/edit`).
   - `GEMINI_API_KEY`: sua chave gratuita do Google AI Studio.
   - `TARGET_GROUP_JID`: deixe vazio na primeira execucao.
3. Instale as dependencias (caso ainda nao tenha instalado):
   ```bash
   npm install
   ```
4. Inicie o bot:
   ```bash
   npm start
   ```
5. Escaneie o **QR Code** que aparece no terminal pelo WhatsApp (*Aparelhos Conectados*).
6. No grupo do WhatsApp de voces, envie `/id`. O bot respondera com o ID do grupo (`120363...@g.us`).
7. Cole esse ID em `TARGET_GROUP_JID=` no `.env` e reinicie o bot (`Ctrl+C` e `npm start`). Assim o bot so respondera dentro desse grupo.

## 2. Comandos no Grupo

- `/iniciar 2000` — Define o valor inicial do mes.
- `/fatura` — Lista o valor inicial, todos os gastos com data e o total atual.
- `/fechamento 10` — Configura o fechamento automatico para o dia 10 de cada mes (ou `/fechamento off` para desativar).
- `/fechar` ou `/resetar` — Fecha a fatura atual manualmente, mostra o resumo final e zera a contagem.
- `/ajuda` — Mostra a lista de comandos.

Para lancar um gasto, basta mandar texto normal no grupo (ex: `sorvete 55,30`, `presente ian 100`). Mensagens que nao sao gastos (ex: `bom dia`) sao ignoradas pela IA.

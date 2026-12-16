import { config, validateConfig } from './config.js';
import { checkAndRunAutoClose, startAutoCloseScheduler } from './scheduler.js';
import { ensureSchema } from './sheets.js';
import { startWhatsApp } from './whatsapp.js';

// Evita que erros internos transitorios do Baileys (ex: sendRetryRequest -> bad-request) derrubem o processo
process.on('unhandledRejection', (reason) => {
  console.warn('[Process] UnhandledRejection capturada:', reason?.message || reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Process] UncaughtException capturada:', err?.message || err);
});

async function main() {
  validateConfig();

  console.log('[Sheets] Verificando estrutura da planilha...');
  await ensureSchema();
  console.log('[Sheets] Planilha pronta!');

  await startWhatsApp({
    onConnected: async ({ sendText }) => {
      startAutoCloseScheduler(sendText);
      await checkAndRunAutoClose(sendText);
    },
  });
}

main().catch((err) => {
  console.error('[Fatal]', err.message);
  process.exit(1);
});

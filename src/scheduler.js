import cron from 'node-cron';
import { formatInvoiceText } from './commands.js';
import { config } from './config.js';
import {
  closeCurrentInvoice,
  getConfigMap,
} from './sheets.js';
import { getNowParts } from './utils.js';

let cronStarted = false;

export async function checkAndRunAutoClose(sendText) {
  try {
    const cfg = await getConfigMap();
    const closingDayRaw = cfg.get('dia_fechamento');
    if (!closingDayRaw) return;

    const closingDay = Number(closingDayRaw);
    if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) return;

    const { day, daysInMonth, isoDate } = getNowParts(config.timeZone);
    const effectiveClosingDay = Math.min(closingDay, daysInMonth);
    const lastClosed = cfg.get('ultimo_fechamento_data') || '';

    if (day !== effectiveClosingDay || lastClosed === isoDate) {
      return;
    }

    const closedSummary = await closeCurrentInvoice(isoDate);
    console.log(`[Scheduler] Fatura #${closedSummary.faturaId} fechada automaticamente em ${isoDate}.`);

    if (config.targetGroupJid && sendText) {
      const msg = [
        '⏰ *Fechamento automatico da fatura!*',
        '',
        formatInvoiceText(closedSummary, { closed: true }),
        '',
        'Contagem resetada para o proximo mes. Use `/iniciar <valor>` se quiser definir um valor inicial.',
      ].join('\n');

      await sendText(config.targetGroupJid, msg);
    }
  } catch (err) {
    console.error('[Scheduler] Erro no fechamento automatico:', err);
  }
}

export function startAutoCloseScheduler(sendText) {
  if (cronStarted) return;
  cronStarted = true;

  // Roda todos os dias as 23:55 no fuso configurado
  cron.schedule(
    '55 23 * * *',
    () => {
      checkAndRunAutoClose(sendText);
    },
    { timezone: config.timeZone }
  );

  console.log(`[Scheduler] Agendador de fechamento ativo (23:55 ${config.timeZone}).`);
}

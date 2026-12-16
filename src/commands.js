import { parseExpenseMessage } from './ai.js';
import { config } from './config.js';
import {
  addExpense,
  closeCurrentInvoice,
  getInvoiceSummary,
  setConfigValues,
  setInitialAmount,
} from './sheets.js';
import { formatBrNumber, getNowParts, parseBrNumber } from './utils.js';

export function formatInvoiceText(summary, { closed = false } = {}) {
  const lines = [];
  lines.push(closed ? `*Fatura #${summary.faturaId} (FECHADA)*` : `*Fatura #${summary.faturaId}*`);
  lines.push(`Inicial do mes ${formatBrNumber(summary.initialAmount)}`);

  for (const item of summary.items) {
    lines.push(`${item.description} ${formatBrNumber(item.amount)} ${item.date}`);
  }

  lines.push('');
  lines.push(`*Total: R$ ${formatBrNumber(summary.total)}*`);

  if (!closed && summary.closingDay) {
    lines.push(`Fechamento automatico: dia ${summary.closingDay}`);
  }

  return lines.join('\n');
}

function getHelpText() {
  return [
    '*Comandos disponiveis:*',
    '• `/iniciar <valor>` — Define o valor inicial do mes (ex: `/iniciar 2000`)',
    '• `/fatura` — Mostra os lancamentos e o total da fatura atual',
    '• `/fechamento <dia>` — Define o dia do fechamento automatico (1 a 31, ou `/fechamento off`)',
    '• `/fechar` ou `/resetar` — Fecha a fatura atual e zera para o proximo mes',
    '• `/id` — Mostra o ID deste grupo para configurar no `.env`',
    '',
    'Para lancar um gasto, basta enviar a mensagem no grupo (ex: `sorvete 55,30`).',
  ].join('\n');
}

export async function handleIncomingMessage({ chatJid, senderName, text }) {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // Comando /id funciona em qualquer grupo para facilitar a configuracao inicial
  if (/^\/id\b/i.test(trimmed)) {
    return `ID deste chat/grupo:\n\`${chatJid}\``;
  }

  // Se TARGET_GROUP_JID estiver configurado, ignora mensagens de outros chats
  if (config.targetGroupJid && chatJid !== config.targetGroupJid) {
    return null;
  }

  // Se TARGET_GROUP_JID ainda nao foi configurado, so responde em grupos
  if (!config.targetGroupJid && !chatJid.endsWith('@g.us')) {
    return null;
  }

  if (/^\/(ajuda|help)\b/i.test(trimmed)) {
    return getHelpText();
  }

  // /iniciar <valor>
  const iniciarMatch = trimmed.match(/^\/iniciar(?:\s+(.+))?$/i);
  if (iniciarMatch) {
    const rawVal = iniciarMatch[1];
    const amount = parseBrNumber(rawVal, { allowZero: true });
    if (amount === null) {
      return 'Uso correto: `/iniciar 2000` (informe um valor valido maior ou igual a 0).';
    }
    const summary = await setInitialAmount(amount);
    return `Inicial do mes definido para *R$ ${formatBrNumber(amount)}*.\nTotal atual: *R$ ${formatBrNumber(summary.total)}*`;
  }

  // /fatura
  if (/^\/fatura\b/i.test(trimmed)) {
    const summary = await getInvoiceSummary();
    return formatInvoiceText(summary);
  }

  // /fechamento <dia|off>
  const fechamentoMatch = trimmed.match(/^\/fechamento(?:\s+(.+))?$/i);
  if (fechamentoMatch) {
    const arg = (fechamentoMatch[1] || '').trim().toLowerCase();
    if (!arg) {
      const summary = await getInvoiceSummary();
      return summary.closingDay
        ? `Dia de fechamento automatico atual: *dia ${summary.closingDay}*.\nPara alterar, use \`/fechamento 10\` ou \`/fechamento off\`.`
        : 'Fechamento automatico esta *desativado*. Use `/fechamento 10` para definir um dia.';
    }

    if (arg === 'off' || arg === 'desativar') {
      await setConfigValues({ dia_fechamento: '' });
      return 'Fechamento automatico *desativado*.';
    }

    const day = Number(arg);
    if (!Number.isInteger(day) || day < 1 || day > 31) {
      return 'Informe um dia valido entre 1 e 31 (ex: `/fechamento 10`) ou `/fechamento off`.';
    }

    await setConfigValues({ dia_fechamento: String(day) });
    return `Fechamento automatico configurado para todo *dia ${day}* de cada mes.`;
  }

  // /fechar ou /resetar
  if (/^\/(fechar|resetar)\b/i.test(trimmed)) {
    const { isoDate } = getNowParts(config.timeZone);
    const closedSummary = await closeCurrentInvoice(isoDate);
    return `${formatInvoiceText(closedSummary, { closed: true })}\n\nFatura fechada e contagem resetada! Use \`/iniciar <valor>\` se quiser definir um valor inicial para o novo mes.`;
  }

  // Ignora outros comandos desconhecidos comecando com /
  if (trimmed.startsWith('/')) {
    return 'Comando nao reconhecido. Envie `/ajuda` para ver os comandos disponiveis.';
  }

  // Mensagem normal -> interpreta como possivel gasto via IA (com fallback regex)
  const parsed = await parseExpenseMessage(trimmed);
  if (!parsed.isExpense) {
    return null;
  }

  const { dateStr, timeStr } = getNowParts(config.timeZone);
  const summary = await addExpense({
    dateStr,
    timeStr,
    who: senderName || 'Participante',
    description: parsed.description,
    amount: parsed.amount,
  });

  return `${parsed.description} *R$ ${formatBrNumber(parsed.amount)}* salvo!\nNovo total: *R$ ${formatBrNumber(summary.total)}*`;
}

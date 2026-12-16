/**
 * Converte strings numericas no padrao BR ou EN (ex: "55,30", "2.000,00", "100") em numero.
 */
export function parseBrNumber(raw, { allowZero = false } = {}) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    if (allowZero ? raw < 0 : raw <= 0) return null;
    return Math.round(raw * 100) / 100;
  }

  if (typeof raw !== 'string') return null;
  let cleaned = raw.replace(/R\$/gi, '').trim();
  if (!cleaned) return null;

  if (cleaned.includes('.') && cleaned.includes(',')) {
    // Ex: 2.000,50 -> remove separador de milhar e troca virgula por ponto
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }

  // Remove espacos restantes
  cleaned = cleaned.replace(/\s+/g, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;

  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  if (allowZero ? num < 0 : num <= 0) return null;

  return Math.round(num * 100) / 100;
}

/**
 * Formata numero para o padrao brasileiro (ex: 2055.3 -> "2.055,30").
 */
export function formatBrNumber(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Retorna data/hora atuais no fuso horario configurado.
 */
export function getNowParts(timeZone = 'America/Sao_Paulo') {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = Object.fromEntries(
    formatter.formatToParts(now).map((p) => [p.type, p.value])
  );

  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const daysInMonth = new Date(year, month, 0).getDate();

  return {
    dateStr: `${parts.day}/${parts.month}/${parts.year}`,
    timeStr: `${parts.hour}:${parts.minute}`,
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    day,
    month,
    year,
    daysInMonth,
  };
}

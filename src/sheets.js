import fs from 'node:fs';
import { google } from 'googleapis';
import { config } from './config.js';
import { parseBrNumber } from './utils.js';

const SHEET_LANCAMENTOS = 'lancamentos';
const SHEET_CONFIG = 'config';

const LANCAMENTOS_HEADERS = [
  'fatura_id',
  'data',
  'hora',
  'quem',
  'descricao',
  'valor',
  'status',
];

const CONFIG_HEADERS = ['chave', 'valor'];

let sheetsClient = null;

async function getClient() {
  if (sheetsClient) return sheetsClient;

  if (!fs.existsSync(config.googleCredentialsPath)) {
    throw new Error(
      `Arquivo de credenciais nao encontrado em: ${config.googleCredentialsPath}`
    );
  }

  const auth = new google.auth.GoogleAuth({
    keyFile: config.googleCredentialsPath,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  sheetsClient = google.sheets({ version: 'v4', auth });
  return sheetsClient;
}

/**
 * Garante que as abas 'lancamentos' e 'config' existam com cabecalhos padrao.
 */
export async function ensureSchema() {
  const sheets = await getClient();
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: config.spreadsheetId,
  });

  const existingTitles = new Set(
    (meta.data.sheets || []).map((s) => s.properties?.title)
  );

  const requests = [];
  if (!existingTitles.has(SHEET_LANCAMENTOS)) {
    requests.push({ addSheet: { properties: { title: SHEET_LANCAMENTOS } } });
  }
  if (!existingTitles.has(SHEET_CONFIG)) {
    requests.push({ addSheet: { properties: { title: SHEET_CONFIG } } });
  }

  if (requests.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: config.spreadsheetId,
      requestBody: { requests },
    });
  }

  // Garante cabecalhos em 'lancamentos'
  const lancHeaderRes = await sheets.spreadsheets.values.get({
    spreadsheetId: config.spreadsheetId,
    range: `${SHEET_LANCAMENTOS}!A1:G1`,
  });
  if (!lancHeaderRes.data.values || lancHeaderRes.data.values.length === 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: config.spreadsheetId,
      range: `${SHEET_LANCAMENTOS}!A1:G1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [LANCAMENTOS_HEADERS] },
    });
  }

  // Garante cabecalhos e valores iniciais em 'config'
  const cfgRes = await sheets.spreadsheets.values.get({
    spreadsheetId: config.spreadsheetId,
    range: `${SHEET_CONFIG}!A1:B20`,
  });

  if (!cfgRes.data.values || cfgRes.data.values.length === 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: config.spreadsheetId,
      range: `${SHEET_CONFIG}!A1:B5`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [
          CONFIG_HEADERS,
          ['fatura_atual_id', '1'],
          ['valor_inicial', '0'],
          ['dia_fechamento', ''],
          ['ultimo_fechamento_data', ''],
        ],
      },
    });
  }
}

export async function getConfigMap() {
  const sheets = await getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.spreadsheetId,
    range: `${SHEET_CONFIG}!A2:B50`,
  });

  const map = new Map();
  for (const row of res.data.values || []) {
    if (row[0]) {
      map.set(String(row[0]).trim(), row[1] !== undefined ? String(row[1]).trim() : '');
    }
  }
  return map;
}

export async function setConfigValues(updates) {
  const sheets = await getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.spreadsheetId,
    range: `${SHEET_CONFIG}!A2:B50`,
  });

  const rows = res.data.values || [];
  const rowIndexByKey = new Map();
  rows.forEach((row, idx) => {
    if (row[0]) rowIndexByKey.set(String(row[0]).trim(), idx + 2);
  });

  const dataToUpdate = [];
  const rowsToAppend = [];

  for (const [key, value] of Object.entries(updates)) {
    const strVal = value === null || value === undefined ? '' : String(value);
    if (rowIndexByKey.has(key)) {
      const rowNum = rowIndexByKey.get(key);
      dataToUpdate.push({
        range: `${SHEET_CONFIG}!A${rowNum}:B${rowNum}`,
        values: [[key, strVal]],
      });
    } else {
      rowsToAppend.push([key, strVal]);
    }
  }

  if (dataToUpdate.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: config.spreadsheetId,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: dataToUpdate,
      },
    });
  }

  if (rowsToAppend.length > 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: config.spreadsheetId,
      range: `${SHEET_CONFIG}!A:B`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: rowsToAppend },
    });
  }
}

export async function getOpenInvoiceRows(faturaId) {
  const sheets = await getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.spreadsheetId,
    range: `${SHEET_LANCAMENTOS}!A2:G`,
  });

  const rows = res.data.values || [];
  const items = [];

  rows.forEach((row, idx) => {
    const rowFaturaId = String(row[0] || '').trim();
    const status = String(row[6] || '').trim().toLowerCase();
    if (rowFaturaId === String(faturaId) && status === 'aberta') {
      const amount = parseBrNumber(row[5], { allowZero: true }) ?? 0;
      items.push({
        rowNumber: idx + 2,
        faturaId: rowFaturaId,
        date: row[1] || '',
        time: row[2] || '',
        who: row[3] || '',
        description: row[4] || '',
        amount,
      });
    }
  });

  return items;
}

export async function getInvoiceSummary() {
  const cfg = await getConfigMap();
  const faturaId = cfg.get('fatura_atual_id') || '1';
  const initialAmount = parseBrNumber(cfg.get('valor_inicial'), { allowZero: true }) ?? 0;
  const closingDayRaw = cfg.get('dia_fechamento') || '';
  const closingDay = closingDayRaw ? Number(closingDayRaw) : null;

  const items = await getOpenInvoiceRows(faturaId);
  const expensesSum = items.reduce((acc, item) => acc + item.amount, 0);
  const total = Math.round((initialAmount + expensesSum) * 100) / 100;

  return {
    faturaId,
    initialAmount,
    closingDay,
    items,
    total,
  };
}

export async function setInitialAmount(amount) {
  await setConfigValues({ valor_inicial: Number(amount) });
  return getInvoiceSummary();
}

export async function addExpense({ dateStr, timeStr, who, description, amount }) {
  const sheets = await getClient();
  const cfg = await getConfigMap();
  const faturaId = cfg.get('fatura_atual_id') || '1';

  await sheets.spreadsheets.values.append({
    spreadsheetId: config.spreadsheetId,
    range: `${SHEET_LANCAMENTOS}!A:G`,
    valueInputOption: 'USER_ENTERED',
    requestBody: {
      values: [[
        faturaId,
        dateStr,
        timeStr,
        who,
        description,
        Number(amount),
        'aberta',
      ]],
    },
  });

  return getInvoiceSummary();
}

export async function closeCurrentInvoice(isoDate) {
  const sheets = await getClient();
  const summary = await getInvoiceSummary();

  if (summary.items.length > 0) {
    const data = summary.items.map((item) => ({
      range: `${SHEET_LANCAMENTOS}!G${item.rowNumber}`,
      values: [['fechada']],
    }));

    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: config.spreadsheetId,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data,
      },
    });
  }

  const nextFaturaId = String((Number(summary.faturaId) || 1) + 1);
  await setConfigValues({
    fatura_atual_id: nextFaturaId,
    valor_inicial: '0',
    ultimo_fechamento_data: isoDate,
  });

  return summary;
}

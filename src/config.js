import 'dotenv/config';
import path from 'node:path';

export const config = {
  spreadsheetId: process.env.SPREADSHEET_ID?.trim() || '',
  googleCredentialsPath: path.resolve(
    process.cwd(),
    process.env.GOOGLE_CREDENTIALS_PATH?.trim() || './credentials.json'
  ),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
  targetGroupJid: process.env.TARGET_GROUP_JID?.trim() || '',
  timeZone: process.env.TIMEZONE?.trim() || 'America/Sao_Paulo',
};

export function validateConfig() {
  const missing = [];
  if (!config.spreadsheetId) missing.push('SPREADSHEET_ID');
  if (missing.length > 0) {
    throw new Error(
      `Variaveis obrigatorias faltando no .env: ${missing.join(', ')}`
    );
  }
}

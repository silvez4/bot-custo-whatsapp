import { GoogleGenAI, Type } from '@google/genai';
import { config } from './config.js';
import { parseBrNumber } from './utils.js';

let aiClient = null;

function getAiClient() {
  if (!config.geminiApiKey) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return aiClient;
}

/**
 * Fallback simples por Regex caso a chave Gemini nao esteja configurada ou falhe.
 * Aceita formatos como "sorvete 55,30", "presente ian 100", "55,30 sorvete".
 */
function parseWithRegex(text) {
  const trimmed = text.trim();

  // Caso 1: "<descricao> <valor>"
  let match = trimmed.match(/^(.+?)\s+(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d+(?:[.,]\d{1,2})?)$/i);
  if (match) {
    const description = match[1].trim();
    const amount = parseBrNumber(match[2]);
    if (description && amount) {
      return { isExpense: true, description, amount };
    }
  }

  // Caso 2: "<valor> <descricao>"
  match = trimmed.match(/^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d+(?:[.,]\d{1,2})?)\s+(.+)$/i);
  if (match) {
    const amount = parseBrNumber(match[1]);
    const description = match[2].trim();
    if (description && amount) {
      return { isExpense: true, description, amount };
    }
  }

  return { isExpense: false };
}

/**
 * Usa Gemini para extrair gasto (descricao + valor) de uma mensagem de texto livre.
 * Ignora conversas normais que nao representam um gasto.
 */
export async function parseExpenseMessage(text) {
  const client = getAiClient();
  if (!client) {
    return parseWithRegex(text);
  }

  try {
    const response = await client.models.generateContent({
      model: config.geminiModel,
      contents: `Analise a mensagem enviada em um grupo de WhatsApp de um casal para controle de gastos.\nMensagem: "${text}"\n\nSe a mensagem informar um gasto/compra (ex: "sorvete 55,30", "presente ian 100", "gastei 35 no uber", "42,90 farmacia"), retorne isExpense=true, description curta e limpa (sem o valor), e amount numerico positivo.\nSe for apenas conversa normal, saudacao, duvida ou algo sem valor monetario de gasto, retorne isExpense=false.`,
      config: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isExpense: { type: Type.BOOLEAN },
            description: { type: Type.STRING },
            amount: { type: Type.NUMBER },
          },
          required: ['isExpense'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    if (!parsed.isExpense) {
      return { isExpense: false };
    }

    const amount = parseBrNumber(parsed.amount);
    const description = String(parsed.description || '').trim();
    if (!amount || !description) {
      return parseWithRegex(text);
    }

    return { isExpense: true, description, amount };
  } catch (err) {
    console.warn('[AI] Erro ao consultar Gemini, usando fallback regex:', err.message);
    return parseWithRegex(text);
  }
}

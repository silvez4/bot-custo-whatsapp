import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { handleIncomingMessage } from './commands.js';

const sentMessageIds = new Set();

function extractMessageText(msg) {
  const m = msg.message;
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  );
}

export async function startWhatsApp({ onConnected } = {}) {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });

  async function sendText(jid, text) {
    const sent = await sock.sendMessage(jid, { text });
    if (sent?.key?.id) {
      sentMessageIds.add(sent.key.id);
      // Limita tamanho do Set em memoria
      if (sentMessageIds.size > 500) {
        const first = sentMessageIds.values().next().value;
        sentMessageIds.delete(first);
      }
    }
    return sent;
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\n[WhatsApp] Escaneie o QR Code abaixo no seu WhatsApp (Aparelhos Conectados):');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      console.warn(
        `[WhatsApp] Conexao fechada (codigo ${statusCode}). Reconectando: ${shouldReconnect}`
      );
      if (shouldReconnect) {
        setTimeout(() => startWhatsApp({ onConnected }), 3000);
      } else {
        console.error('[WhatsApp] Sessao desconectada (loggedOut). Apague a pasta auth_info e escaneie novamente.');
      }
    } else if (connection === 'open') {
      console.log('[WhatsApp] Conectado com sucesso!');
      if (onConnected) {
        onConnected({ sendText });
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      try {
        if (!msg.message) continue;
        if (msg.key.id && sentMessageIds.has(msg.key.id)) continue;
        if (msg.key.remoteJid === 'status@broadcast') continue;

        const chatJid = msg.key.remoteJid;
        if (!chatJid) continue;

        const text = extractMessageText(msg);
        if (!text) continue;

        const senderName = msg.pushName || (msg.key.fromMe ? 'Voce' : 'Participante');
        const reply = await handleIncomingMessage({
          chatJid,
          senderName,
          text,
        });

        if (reply) {
          await sendText(chatJid, reply);
        }
      } catch (err) {
        console.error('[WhatsApp] Erro ao processar mensagem:', err);
      }
    }
  });

  return { sock, sendText };
}

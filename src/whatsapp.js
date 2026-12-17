import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { handleIncomingMessage } from './commands.js';

const sentMessageIds = new Set();
let activeSock = null;
let reconnectTimer = null;

function unwrapMessage(message) {
  if (!message) return null;
  if (message.ephemeralMessage?.message) {
    return unwrapMessage(message.ephemeralMessage.message);
  }
  if (message.viewOnceMessage?.message) {
    return unwrapMessage(message.viewOnceMessage.message);
  }
  if (message.viewOnceMessageV2?.message) {
    return unwrapMessage(message.viewOnceMessageV2.message);
  }
  if (message.deviceSentMessage?.message) {
    return unwrapMessage(message.deviceSentMessage.message);
  }
  return message;
}

function extractMessageText(msg) {
  const m = unwrapMessage(msg.message);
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
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (activeSock) {
    try {
      activeSock.ev.removeAllListeners();
      activeSock.end(undefined);
    } catch {
      // ignora erro ao encerrar socket anterior
    }
    activeSock = null;
  }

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

  activeSock = sock;

  async function sendText(jid, text) {
    const sent = await sock.sendMessage(jid, { text });
    if (sent?.key?.id) {
      sentMessageIds.add(sent.key.id);
      if (sentMessageIds.size > 500) {
        const first = sentMessageIds.values().next().value;
        sentMessageIds.delete(first);
      }
    }
    return sent;
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    if (activeSock !== sock) return;

    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\n[WhatsApp] Escaneie o QR Code abaixo no seu WhatsApp (Aparelhos Conectados):');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const errMsg = lastDisconnect?.error?.message || 'desconhecido';
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      console.warn(
        `[WhatsApp] Conexao fechada (codigo=${statusCode}, motivo=${errMsg}). Reconectando=${shouldReconnect}`
      );

      if (shouldReconnect && !reconnectTimer) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          startWhatsApp({ onConnected });
        }, 5000);
      } else if (!shouldReconnect) {
        console.error('[WhatsApp] Sessao desconectada (loggedOut). Apague auth_info e escaneie novamente.');
      }
    } else if (connection === 'open') {
      console.log('[WhatsApp] Conectado com sucesso!');
      if (onConnected) {
        onConnected({ sendText });
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (activeSock !== sock) return;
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

        console.log(`[WhatsApp] Msg em ${chatJid} (fromMe=${Boolean(msg.key.fromMe)}): ${text.slice(0, 60)}`);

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

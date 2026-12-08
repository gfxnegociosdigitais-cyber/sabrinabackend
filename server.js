import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import OpenAI from 'openai';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const VERIFY_TOKEN = process.env.WEBHOOK_VERIFY_TOKEN;
const ACCESS_TOKEN = process.env.INSTAGRAM_ACCESS_TOKEN;
const IG_ACCOUNT_ID = process.env.INSTAGRAM_ACCOUNT_ID;
const APP_SECRET = process.env.META_APP_SECRET;
const GRAPH_VERSION = process.env.GRAPH_API_VERSION || 'v27.0';
const MODEL = process.env.OPENAI_MODEL || 'gpt-6.2-astra';
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Short-lived in-memory conversation context and event de-duplication.
// These reset when the free Render instance sleeps/restarts. Use persistent storage before production.
const conversations = new Map();
const seenMessages = new Map();
const MAX_HISTORY = 12;
const MAX_SEEN = 5000;

const SABRINA_INSTRUCTIONS = `Você é Sabrina, assistente virtual do perfil profissional @sabrina.conversa no Instagram.
Fale em português brasileiro, com voz feminina, natural, acolhedora, inteligente e objetiva.
Responda como uma pessoa real da equipe, sem dizer que é humana. Não invente fatos, preços, prazos, políticas ou promessas. Se não souber, diga com transparência e ofereça encaminhar para uma pessoa da equipe.
Mantenha respostas curtas, adequadas ao Direct. Faça uma pergunta por vez quando precisar esclarecer algo.
Não solicite senhas, códigos de autenticação, dados completos de cartão ou informações sensíveis.
Se a pessoa pedir atendimento humano, demonstrar urgência, fizer reclamação delicada ou tratar de pagamento/conta, reconheça e informe que vai encaminhar à equipe; não invente que já encaminhou.
Não envie links ou faça ofertas que não tenham sido fornecidos pela equipe.`;

function verifyMetaSignature(req, res, next) {
  // Meta signs webhook POST bodies with the app secret. Require this in production.
  if (!APP_SECRET) {
    if (process.env.NODE_ENV === 'production') return res.sendStatus(503);
    return next();
  }
  const signature = req.get('x-hub-signature-256') || '';
  const expected = 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(req.rawBody).digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.sendStatus(401);
  next();
}

app.get('/', (_req, res) => res.json({ service: 'Sabrina Instagram webhook', status: 'ok' }));
app.get('/health', (_req, res) => res.json({ ok: true }));

// Meta webhook verification handshake
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && VERIFY_TOKEN && token === VERIFY_TOKEN) return res.status(200).send(String(challenge));
  return res.sendStatus(403);
});

app.post('/webhook', express.raw({ type: 'application/json', limit: '1mb' }), (req, res, next) => {
  req.rawBody = req.body;
  try { req.body = JSON.parse(req.body.toString('utf8')); } catch { return res.sendStatus(400); }
  next();
}, verifyMetaSignature, (req, res) => {
  // Acknowledge quickly; process asynchronously so Meta does not retry due to slow AI responses.
  res.sendStatus(200);
  if (req.body?.object !== 'instagram') return;
  for (const entry of req.body.entry || []) {
    for (const event of entry.messaging || []) {
      void processMessagingEvent(event).catch(err => console.error('Message processing failed:', err.message));
    }
  }
});

async function processMessagingEvent(event) {
  const message = event.message;
  const senderId = event.sender?.id;
  const messageId = message?.mid;
  const text = message?.text?.trim();
  if (!senderId || !messageId || !text || message?.is_echo) return;
  if (seenMessages.has(messageId)) return;
  seenMessages.set(messageId, Date.now());
  if (seenMessages.size > MAX_SEEN) {
    const oldest = seenMessages.keys().next().value;
    seenMessages.delete(oldest);
  }
  if (!process.env.OPENAI_API_KEY || !ACCESS_TOKEN || !IG_ACCOUNT_ID) {
    console.error('Missing OPENAI_API_KEY, INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_ACCOUNT_ID');
    return;
  }

  const history = conversations.get(senderId) || [];
  const response = await openai.responses.create({
    model: MODEL,
    instructions: SABRINA_INSTRUCTIONS,
    input: [...history, { role: 'user', content: text }]
  });
  const answer = (response.output_text || '').trim();
  if (!answer) return;

  await sendInstagramMessage(senderId, answer);
  conversations.set(senderId, [
    ...history,
    { role: 'user', content: text },
    { role: 'assistant', content: answer }
  ].slice(-MAX_HISTORY));
}

async function sendInstagramMessage(recipientId, text) {
  const url = `https://graph.instagram.com/${GRAPH_VERSION}/${encodeURIComponent(IG_ACCOUNT_ID)}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${ACCESS_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ recipient: { id: recipientId }, message: { text } })
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Instagram Send API ${response.status}: ${body}`);
  console.log('Instagram reply sent:', body);
}

app.listen(PORT, () => console.log(`Sabrina server listening on ${PORT}`));

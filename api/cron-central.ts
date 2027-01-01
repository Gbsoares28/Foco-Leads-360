// Agendador da Central de Operações: o Vercel Cron chama esta função, que
// aciona o backend (AI Studio) com o segredo CENTRAL_CRON_SECRET — o mesmo
// valor precisa existir nas variáveis de ambiente da Vercel e nos Secrets
// do AI Studio. O segredo nunca vai para o navegador nem para o código.
// Plano gratuito (Hobby): cron 1x ao dia. Na delegação e ao abrir a
// Central, a execução é imediata; com tudo fechado, é periódica (diária).
const BACKEND_ORIGIN = 'https://foco-leads-360.ai.studio';

type Req = { headers?: Record<string, string | string[] | undefined> };
type Res = {
  status: (code: number) => Res;
  setHeader: (name: string, value: string) => void;
  send: (body: string) => void;
  json: (body: unknown) => void;
};

export default async function handler(req: Req, res: Res) {
  // O Vercel Cron envia Authorization: Bearer $CRON_SECRET quando a
  // variável CRON_SECRET existe no projeto; aceitamos também a chamada
  // manual autenticada com o mesmo segredo da Central.
  const secret = process.env.CENTRAL_CRON_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const auth = String(req.headers?.authorization || '');
  const authorized = Boolean(
    (cronSecret && auth === `Bearer ${cronSecret}`) ||
    (secret && auth === `Bearer ${secret}`),
  );
  if (!secret) {
    return res.status(503).json({ error: 'Falta CENTRAL_CRON_SECRET nas variáveis de ambiente da Vercel.' });
  }
  if (!authorized) return res.status(401).json({ error: 'Não autorizado.' });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55_000);
  try {
    const response = await fetch(`${BACKEND_ORIGIN}/api/central/cron`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-central-cron-secret': secret },
      body: '{}',
    });
    const text = await response.text();
    res.setHeader('Content-Type', 'application/json');
    return res.status(response.status).send(text);
  } catch {
    return res.status(502).json({ error: 'Backend da Central não respondeu ao agendador.' });
  } finally {
    clearTimeout(timer);
  }
}

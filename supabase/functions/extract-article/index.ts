// Lit une page web publique et renvoie le texte de l'article, pour l'ajouter à une
// bibliothèque de contexte. Le navigateur ne peut pas le faire lui-même (CORS).
//
// Corps : { url }. Réponse toujours en 200 : { title, text, url } ou { error }.
//
// Sécurité : la fonction tourne sur le réseau interne du serveur. Elle refuse donc
// toute adresse qui n'est pas publique (boucle locale, réseaux privés, noms internes),
// y compris après redirection, pour ne pas servir de relais vers les services internes.
import { corsHeaders } from '../shared/corsHeaders.ts';
import { extractArticle } from './extract.ts';

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_CHARS = 400_000;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15_000;

const reply = (body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

function isPrivateIpv4(ip: string): boolean {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

function isPrivateIpv6(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  // On n'accepte que les adresses globales (2000::/3).
  return !/^[23]/.test(v);
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('seuls les liens http et https sont acceptés');
  if (url.username || url.password) throw new Error('lien avec identifiants refusé');
  if (url.port && !['80', '443'].includes(url.port)) throw new Error('port non autorisé');
  const host = url.hostname.toLowerCase();

  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    if (isPrivateIpv4(host)) throw new Error('adresse non publique');
    return;
  }
  if (host.includes(':') || host.startsWith('[')) {
    if (isPrivateIpv6(host)) throw new Error('adresse non publique');
    return;
  }
  if (!host.includes('.') || /\.(local|localhost|internal|lan|home|corp)$/.test(host) || host === 'localhost') {
    throw new Error('adresse non publique');
  }

  const [v4, v6] = await Promise.all([
    Deno.resolveDns(host, 'A').catch(() => [] as string[]),
    Deno.resolveDns(host, 'AAAA').catch(() => [] as string[]),
  ]);
  if (v4.length + v6.length === 0) throw new Error('site introuvable');
  if (v4.some(isPrivateIpv4) || v6.some(isPrivateIpv6)) throw new Error('adresse non publique');
}

async function readLimited(response: Response): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  const out = new Uint8Array(Math.min(size, MAX_BYTES));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, out.length - offset);
    out.set(part, offset);
    offset += part.length;
    if (offset >= out.length) break;
  }
  return out;
}

function decode(bytes: Uint8Array, contentType: string): string {
  const fromHeader = contentType.match(/charset=["']?([\w-]+)/i)?.[1];
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const fromMeta = head.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1];
  for (const label of [fromHeader, fromMeta, 'utf-8']) {
    if (!label) continue;
    try {
      return new TextDecoder(label).decode(bytes);
    } catch { /* jeu de caractères inconnu : on essaie le suivant */ }
  }
  return new TextDecoder().decode(bytes);
}

async function fetchPage(start: URL, signal: AbortSignal): Promise<{ response: Response; url: URL }> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    const response = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LecteurArticle/1.0)',
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.5',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location) throw new Error('redirection sans destination');
      url = new URL(location, url);
      continue;
    }
    return { response, url };
  }
  throw new Error('trop de redirections');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'méthode non autorisée' });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const body = await req.json().catch(() => ({}));
    const raw = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!raw || raw.length > 2000) return reply({ error: 'lien manquant ou trop long' });

    let start: URL;
    try {
      start = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      return reply({ error: 'ce lien n\'est pas une adresse web valide' });
    }

    const { response, url } = await fetchPage(start, controller.signal);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      const reason = response.status === 401 || response.status === 403
        ? 'le site refuse la lecture automatique (accès protégé ou réservé aux abonnés)'
        : response.status === 404 ? 'page introuvable' : `le site a répondu ${response.status}`;
      return reply({ error: reason });
    }

    const contentType = response.headers.get('content-type') || '';
    if (/application\/pdf/i.test(contentType)) {
      await response.body?.cancel().catch(() => {});
      return reply({ error: 'ce lien mène à un PDF : téléchargez-le puis déposez le fichier dans la bibliothèque' });
    }
    if (contentType && !/text\/html|application\/xhtml|text\/plain/i.test(contentType)) {
      await response.body?.cancel().catch(() => {});
      return reply({ error: 'ce lien ne mène pas à une page d\'article' });
    }

    const page = decode(await readLimited(response), contentType);
    const article = /text\/plain/i.test(contentType)
      ? { title: '', text: page.trim() }
      : extractArticle(page);

    if (article.text.length < 200) {
      return reply({ error: 'aucun texte lisible sur cette page (contenu chargé par script, ou accès protégé)' });
    }
    return reply({
      title: article.title || url.hostname.replace(/^www\./, ''),
      text: article.text.slice(0, MAX_CHARS),
      url: url.toString(),
    });
  } catch (e) {
    const message = (e as Error).name === 'AbortError' ? 'le site met trop de temps à répondre' : (e as Error).message;
    console.error('[extract-article]', message);
    return reply({ error: message || 'lecture impossible' });
  } finally {
    clearTimeout(timer);
  }
});

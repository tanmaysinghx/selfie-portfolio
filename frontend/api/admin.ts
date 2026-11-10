import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { json, readJsonBody } from './_lib/backend';
import { GET as insights } from './insights';

const EMAIL = 'tanmaysinghx@gmail.com';
const HASH = 'ccf8edb47c5865351faf5d491b2f4aae0c343ab273ea0b052079d94a55c47e2c407ad7306a5b742e0e328bfbb1bb253e25749029c78d8439670274a7bf768267';
const COOKIE = 'selfie_admin';
const TTL = 8 * 60 * 60;
const derive = promisify(scrypt);
function sign(value: string): string {
  return createHmac('sha256', process.env.BACKEND_API_KEY!).update(`admin-session:${value}`).digest('hex');
}
function authenticated(request: Request): boolean {
  if (!process.env.BACKEND_API_KEY) return false;
  const token = request.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const parts = token?.split('.');
  if (!parts || parts.length !== 3) return false;
  const [expires, nonce, signature] = parts;
  if (!/^\d+$/.test(expires) || !/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const now = Math.floor(Date.now() / 1000);
  return Number(expires) > now && Number(expires) <= now + TTL && timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(`${expires}.${nonce}`), 'hex'));
}
function cookie(request: Request, value: string, age: number): string {
  return `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${age}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
}
export async function GET(request: Request): Promise<Response> {
  if (!authenticated(request)) return json({ error: 'Sign in to continue.' }, 401);
  const response = await insights();
  response.headers.set('cache-control', 'private, no-store');
  response.headers.delete('cdn-cache-control');
  return response;
}
export async function POST(request: Request): Promise<Response> {
  const { body, error } = await readJsonBody(request);
  if (error) return error;
  if (body?.['action'] === 'logout') return json({ ok: true }, 200, { 'set-cookie': cookie(request, '', 0) });
  if (!process.env.BACKEND_API_KEY) return json({ error: 'Admin login is unavailable. Configure the server API key.' }, 503);
  const email = body?.['email'];
  const password = body?.['password'];
  if (typeof email !== 'string' || typeof password !== 'string' || password.length > 256) return json({ error: 'Invalid email or password.' }, 401);
  const hash = await derive(password, 'selfie-admin-v1', 64) as Buffer;
  if (!timingSafeEqual(hash, Buffer.from(HASH, 'hex')) || email.trim().toLowerCase() !== EMAIL) {
    return json({ error: 'Invalid email or password.' }, 401);
  }
  const value = `${Math.floor(Date.now() / 1000) + TTL}.${randomBytes(16).toString('hex')}`;
  return json({ ok: true }, 200, { 'set-cookie': cookie(request, `${value}.${sign(value)}`, TTL) });
}

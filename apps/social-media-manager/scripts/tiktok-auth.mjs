import 'dotenv/config';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { getAccountCredentials, upsertAccount } from './accounts-store.mjs';

const args = process.argv.slice(2);
const accountArg = args.includes('--account') ? args[args.indexOf('--account') + 1] : null;
const creds = getAccountCredentials(accountArg);
const { clientKey: TIKTOK_CLIENT_KEY, clientSecret: TIKTOK_CLIENT_SECRET } = creds.tiktok;

if (!TIKTOK_CLIENT_KEY || !TIKTOK_CLIENT_SECRET) {
  console.error(`Missing TikTok clientKey or clientSecret for account "${creds.account.id}" in data/accounts.json`);
  process.exit(1);
}

const REDIRECT_URI = 'https://shivjsdev.github.io/resonance-loops-legal/callback';
const csrfState = crypto.randomBytes(16).toString('hex');
const codeVerifier = crypto.randomBytes(32).toString('base64url');
const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

const authUrl = new URL('https://www.tiktok.com/v2/auth/authorize/');
authUrl.searchParams.set('client_key', TIKTOK_CLIENT_KEY);
authUrl.searchParams.set('scope', 'user.info.basic,video.publish');
authUrl.searchParams.set('response_type', 'code');
authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
authUrl.searchParams.set('state', csrfState);
authUrl.searchParams.set('code_challenge', codeChallenge);
authUrl.searchParams.set('code_challenge_method', 'S256');

console.log(`\n1. Open this URL in your browser and authorize TikTok for "${creds.account.name}" (${creds.account.id}):\n`);
console.log(authUrl.toString());
console.log('\n2. After approving, TikTok will redirect to your callback URL with ?code=... in the address bar.');
console.log('   Paste the FULL redirected URL (or just the code value) below and press Enter:\n');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('> ', async (input) => {
  rl.close();
  const trimmed = input.trim();
  let code = trimmed;
  if (trimmed.startsWith('http')) {
    code = new URL(trimmed).searchParams.get('code') || '';
  }
  if (!code) {
    console.error('Could not find "code" in your input.');
    process.exit(1);
  }

  try {
    const tokenRes = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: TIKTOK_CLIENT_KEY,
        client_secret: TIKTOK_CLIENT_SECRET,
        code,
        grant_type: 'authorization_code',
        redirect_uri: REDIRECT_URI,
        code_verifier: codeVerifier
      })
    });
    const data = await tokenRes.json();
    if (!data.access_token) {
      throw new Error(JSON.stringify(data));
    }

    upsertAccount({
      id: creds.account.id,
      credentials: { tiktok: { accessToken: data.access_token } }
    });
    console.log(`\nSaved TikTok accessToken to data/accounts.json for account "${creds.account.id}".\n`);
  } catch (err) {
    console.error('Error exchanging code:', err.message);
    process.exit(1);
  }
});

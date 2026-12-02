import 'dotenv/config';
import http from 'node:http';
import { google } from 'googleapis';
import { getAccountCredentials, upsertAccount } from './accounts-store.mjs';

const args = process.argv.slice(2);
const accountArg = args.includes('--account') ? args[args.indexOf('--account') + 1] : null;
const creds = getAccountCredentials(accountArg);
const { clientId: YOUTUBE_CLIENT_ID, clientSecret: YOUTUBE_CLIENT_SECRET } = creds.youtube;

if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET) {
  console.error(`Missing YouTube clientId or clientSecret for account "${creds.account.id}" in data/accounts.json`);
  process.exit(1);
}

const REDIRECT_URI = 'http://127.0.0.1:3456/oauth2callback';
const oauth2Client = new google.auth.OAuth2(YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, REDIRECT_URI);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent',
  scope: [
    'https://www.googleapis.com/auth/youtube.upload',
    'https://www.googleapis.com/auth/youtube.readonly'
  ]
});

console.log(`\n1. Open this URL in your browser and authorize YouTube for "${creds.account.name}" (${creds.account.id}):\n`);
console.log(authUrl);
console.log('\nWaiting for callback on http://127.0.0.1:3456/oauth2callback ...\n');

const server = http.createServer(async (req, res) => {
  if (!req.url?.startsWith('/oauth2callback')) return;
  const url = new URL(req.url, REDIRECT_URI);
  const code = url.searchParams.get('code');
  if (!code) {
    res.end('No code received.');
    return;
  }
  try {
    const { tokens } = await oauth2Client.getToken(code);
    if (tokens.refresh_token) {
      upsertAccount({
        id: creds.account.id,
        credentials: { youtube: { refreshToken: tokens.refresh_token } }
      });
      console.log(`Saved YouTube refreshToken to data/accounts.json for account "${creds.account.id}".\n`);
    } else {
      console.log('No refresh_token returned (try revoking access or using prompt=consent).');
    }
    res.end('Authorization successful! You can close this tab and check your terminal.');
  } catch (err) {
    res.end('Error exchanging code: ' + err.message);
    console.error(err);
  } finally {
    server.close();
  }
});

server.listen(3456, '127.0.0.1');

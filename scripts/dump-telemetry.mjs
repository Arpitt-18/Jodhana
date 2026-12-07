/**
 * Pull the telemetry collection out of Firestore into a JSON file.
 *
 *   node scripts/dump-telemetry.mjs            -> telemetry.json
 *   node scripts/dump-telemetry.mjs out.json
 *
 * Reads the same six VITE_FIREBASE_* values the app uses, from .env in the
 * project root, signs in anonymously, and reads `telemetry`.
 *
 * Firestore's rules currently close client reads on that collection, so this
 * only works while `allow read: if false;` is temporarily changed to
 * `allow read: if signedIn();`. Put it back to false afterwards.
 */
import fs from 'node:fs';
import path from 'node:path';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { collection, getDocs, getFirestore } from 'firebase/firestore';

const out = process.argv[2] ?? 'telemetry.json';

function readEnv(file) {
  const values = {};
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    values[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return values;
}

const env = readEnv(path.resolve('.env'));
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID
};

const missing = Object.entries(config).filter(([, value]) => !value).map(([key]) => key);
if (missing.length > 0) {
  console.error(`.env is missing: ${missing.join(', ')}`);
  process.exit(1);
}

const app = initializeApp(config);
const db = getFirestore(app);

await signInAnonymously(getAuth(app));

const snapshot = await getDocs(collection(db, 'telemetry'));
const rows = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));

fs.writeFileSync(out, JSON.stringify(rows, null, 2));
console.log(`${rows.length} records -> ${out}`);
console.log('now run: node scripts/telemetry-report.mjs ' + out);

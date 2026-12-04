# Firebase setup (free) - online rooms

The game keeps every move in Firestore and signs players in anonymously, so it
needs your own Firebase project. The free Spark plan is enough.

## 1. Create the project

1. Go to https://console.firebase.google.com → **Add project**.
2. Name it anything, e.g. `mol-bhaav`. Google Analytics is not needed.

## 2. Turn on anonymous sign-in

1. **Build → Authentication → Get started**.
2. **Sign-in method → Anonymous → Enable → Save**.

## 3. Create the database

1. **Build → Firestore Database → Create database**.
2. Pick a region close to you (e.g. `asia-south1`).
3. Start in **production mode** - the repo's rules do the access control.

## 4. Publish the security rules

The rules in `firestore.rules` allow signed-in players to append game events
and read games they are part of.

```bash
npm install -g firebase-tools
firebase login
firebase use --add          # pick your new project, alias it "default"
firebase deploy --only firestore:rules
```

Or paste the contents of `firestore.rules` into
**Firestore → Rules** in the console and press **Publish**.

## 5. Get the web config

1. **Project settings (gear) → General → Your apps → Web (`</>`)**.
2. Register the app (no hosting needed).
3. Copy the `firebaseConfig` values into `.env`:

```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=mol-bhaav.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=mol-bhaav
VITE_FIREBASE_STORAGE_BUCKET=mol-bhaav.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

Note: these values are public by design and get compiled into the client. The
rules, not the keys, are what protect the data.

## 6. Update .firebaserc

Set your project id so `firebase deploy` targets the right project:

```json
{ "projects": { "default": "mol-bhaav" } }
```

## 7. Authorise your Pages domain

**Authentication → Settings → Authorized domains → Add domain** →
`yourname.github.io`. Without this, anonymous sign-in fails on the live site
with a `auth/unauthorized-domain` error.

## 8. Run it

```bash
npm install
npm run dev     # http://127.0.0.1:5185
```

Open the page, create a game, and share the five-letter code. `localhost` is
authorised by default, so local play works before you touch step 7.

## For GitHub Pages builds

Add the six `VITE_FIREBASE_*` values as **repository secrets**, and pass them to
the build step as environment variables - Vite inlines them at build time, so
they must be present during `npm run build`, not at runtime.

# Talkzy: video call anyone in the world

Sign up, see who's online from every country, send an invite, and when they accept you're on a live video call. No meeting links.

Everything runs on **Firebase** (free plan), so you don't need your own server.

---

## Files

| File | What it is |
|---|---|
| `index.html` | The website (sign up, people list, call screen) |
| `style.css` | The look |
| `app.js` | Accounts, online status, invites, video calls |
| `firebase-config.js` | **You paste your Firebase keys here** |
| `firestore.rules` | Security: who can read what |
| `privacy.html` | Privacy policy (fill in your date and contact email) |
| `firebase.json` | Settings for putting the site online |

---

## Setup (about 15 minutes)

### 1. Create a Firebase project
1. Go to https://console.firebase.google.com and sign in with Google.
2. Click **Add project**, name it (e.g. `talkzy`) and click through.

### 2. Turn on sign-up
1. Open **Build → Authentication → Get started**.
2. Under **Sign-in method**, enable **Email/Password** and **Google**.

### 3. Create the database
1. Open **Build → Firestore Database → Create database**.
2. Pick a location close to most of your users and start in **production mode**.
3. Open the **Rules** tab, delete everything, paste the contents of `firestore.rules` and click **Publish**.

### 4. Connect the website to Firebase
1. Go to **Project settings** (gear icon) → **Your apps** → click the **</>** (Web) icon.
2. Register the app and copy the `firebaseConfig` object it shows.
3. Paste it into `firebase-config.js`, replacing the placeholder.

### 5. Try it on your computer
The camera only works on `https://` or `localhost`. In this folder, run:
```
npx serve .
```
Then open http://localhost:3000. To test a call, open a second browser (or an incognito window), sign up as a second user and invite yourself.

### 6. Put it online (free)

**Option A: GitHub Pages (already set up in this repo).** Every push to `main` publishes the site to:
https://shavkatovichb1-cyber.github.io/Talkz/

After you paste your Firebase config, add `shavkatovichb1-cyber.github.io` under **Firebase → Authentication → Settings → Authorized domains**, or Google sign-in won't work.

**Option B: Firebase Hosting**
```
npm install -g firebase-tools
firebase login
firebase use --add        # choose your project
firebase deploy
```
You'll get a link like `https://talkzy.web.app`. Share it with anyone in the world.

If you use your own domain, add it under **Authentication → Settings → Authorized domains**.

---

## Where the emails are

- **Authentication → Users** in the Firebase console lists every account and email.
- **Firestore → `private` collection** has each user's email, name, country and the time they agreed to the privacy policy.
- To download all of them: `firebase auth:export users.json --format=json`

Other users can **never** see emails. Only you can, in the console.

Before launch, fill in the date and your contact email in `privacy.html`. Use the emails only for what the policy says, and don't sell them. Laws like Europe's GDPR require this.

---

## Making calls work everywhere (TURN server)

Most calls connect with the free Google STUN servers already set up. About 10–20% of people are behind strict networks (some schools, offices, mobile carriers), and their calls will say **"Connection failed"**. To fix that, add a TURN server:

1. Get free TURN credentials, e.g. from https://www.metered.ca/stun-turn (free tier) or run your own with `coturn`.
2. Add it to `iceServers` in `firebase-config.js` (an example line is already there).

---

## How it works (short version)

- **Online status:** each logged-in user updates `lastSeen` every 45 seconds. Anyone seen in the last 2 minutes shows as online.
- **Invites:** clicking *Invite* creates a `calls` document with `status: "pending"`. The other user's page is listening and shows the Accept/Decline popup. Unanswered invites expire after 45 seconds.
- **Calls:** after they accept, the two browsers exchange connection info through that document and then send video and audio directly to each other (WebRTC). Calls are never stored.

## Ideas for next versions
- Text chat during calls
- Friends list and "call again"
- Screen sharing (`getDisplayMedia`)
- Group calls (3+ people)
- Block or report users (important once strangers can invite each other)

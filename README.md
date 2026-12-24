# GoalNote

A lightweight daily, weekly, and monthly goal tracker with a welcome page, separate About and Contact pages, and Yuno (light) / Asta (dark) themes.

## Firebase setup

1. In Firebase Console for `goalnote-1343a`, enable **Authentication → Google** and create a **Cloud Firestore** database.
2. Replace the Firestore rules in the console with the contents of [`firestore.rules`](./firestore.rules). Or, after installing the Firebase CLI and signing in with `firebase login`, deploy them from this folder with:

   ```sh
   firebase deploy --only firestore:rules
   ```

   The included [`firebase.json`](./firebase.json) and [`.firebaserc`](./.firebaserc) target the supplied Firebase project.
3. In **Authentication → Settings → Authorized domains**, add the domain where GoalNote is hosted. `localhost` is usually available for local development.
4. Open the app through a local static web server (for example, VS Code Live Server or `python -m http.server 8000`) rather than opening `index.html` directly. The Firebase SDK is loaded as browser modules from Google's CDN, so an internet connection is required.

The client configuration is in [`firebase-config.js`](./firebase-config.js). Firebase web API keys are public identifiers; access control is enforced by Firestore Security Rules, not by hiding this file. GoalNote stores goals at `users/{Firebase UID}/goals/{goal ID}`. The rules only allow an authenticated user to read or change documents under their own UID.

The previous demo's local-storage goals are not imported automatically. This avoids moving data from a shared browser profile into whichever account signs in first. Re-create any goals you want to keep after signing in.

## Features

- Google sign-in with Firebase Authentication
- Private, per-account goal storage in Cloud Firestore
- Daily, weekly, and monthly goals with check-ins
- User-entered goal categories with suggestions from previous categories
- Weekly activity chart, progress calendar, and recent wins
- Yuno light and Asta dark themes
- Responsive dashboard


## Install GoalNote in your browser

GoalNote is configured as an installable Progressive Web App (PWA).

1. Deploy the contents of this folder to a web host that serves the site over **HTTPS** (or use `localhost` for development).
2. Open the deployed site in a supported browser such as Chrome or Edge.
3. Select **Install app** in the page header. If the browser does not offer the install prompt, use the browser menu and choose **Install GoalNote** or **Add to Home Screen**.
4. On iPhone/iPad, open the site in Safari, tap **Share**, then **Add to Home Screen**.

The service worker caches the app shell for faster repeat visits and limited offline access. Google sign-in and Firestore syncing still require an internet connection. Browser install prompts are controlled by the browser and may appear only after its installability checks pass.

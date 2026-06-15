# APEX — install it on your phone

This is your fitness app as a real, installable web app (a "PWA"). It runs
fully offline once installed, costs nothing, and makes zero network calls.
All your data (workouts, splits, nutrition, photos) is stored privately on
your own device.

You'll do three things: **build it**, **put it online (free)**, and
**install it** on your phone. Total time: ~20 minutes. You only need a
computer with Node.js for the build step.

---

## What you need first (one time)

Install **Node.js** (this gives you the `npm` command used below):

- Go to https://nodejs.org and download the "LTS" version.
- Run the installer, click through the defaults.
- To confirm it worked, open a terminal and type `node -v` — you should see
  a version number like `v20.x` or `v22.x`.

Opening a terminal:
- **Mac:** press Cmd+Space, type "Terminal", hit Enter.
- **Windows:** press the Start key, type "PowerShell", hit Enter.

---

## Step 1 — Build the app

In the terminal, go into this folder and run two commands. (Replace the path
with wherever you unzipped this `apex` folder.)

```bash
cd path/to/apex
npm install
npm run build
```

- `npm install` downloads the build tools (one time, ~30 seconds).
- `npm run build` creates a `dist` folder — that folder IS your finished app.

When it finishes you'll see a `dist` folder appear inside `apex`. That's all
you need for the next step.

> Want to preview it on your computer first? Run `npm run preview` and open
> the link it prints (something like `http://localhost:4173`).

---

## Step 2 — Put it online for free (Netlify, no account-command needed)

The easiest way, no command line:

1. Go to https://app.netlify.com/drop
2. Drag the **`dist`** folder (the one you just built) onto that page.
3. Netlify uploads it and gives you a link like
   `https://random-name-123.netlify.app`. That's your live app.
4. (Optional) Make a free Netlify account to rename the link to something
   like `https://my-apex.netlify.app` and keep it permanently.

> Prefer Vercel or Cloudflare Pages? Same idea — both have free drag-and-drop
> or folder-deploy options. Point them at the `dist` folder.
>
> Using **GitHub Pages** instead? Open `vite.config.js` and change
> `base: "/"` to `base: "/your-repo-name/"`, then rebuild before deploying.

---

## Step 3 — Install it on your phone

Open that Netlify link in your phone's browser, then add it to your home
screen:

**iPhone (use Safari):**
1. Open the link in Safari.
2. Tap the Share button (the square with an arrow).
3. Scroll down, tap **"Add to Home Screen"**, then **Add**.
4. APEX now has its own icon and opens full-screen like a normal app.

**Android (use Chrome):**
1. Open the link in Chrome.
2. Tap the **⋮** menu (top right).
3. Tap **"Add to Home screen"** / **"Install app"**, then confirm.

That's it. Launch it from the icon and it works offline.

---

## Good to know

- **Your data is local.** Workouts/splits/nutrition live in your browser
  storage; progress photos live in your phone's IndexedDB. Nothing is uploaded
  anywhere. The flip side: clearing the installed app's data, or deleting it,
  removes your history. There's no cloud backup (by design — that's what keeps
  it free and private).
- **Updating the app later.** If I give you new code, just rebuild
  (`npm run build`) and drag the new `dist` folder to Netlify again. The
  installed app updates itself next time you open it.
- **It's already a clean base for the App Store later.** If you ever want APEX
  in the Apple App Store / Google Play, this same project wraps into a native
  shell with Capacitor — no rewrite needed.

---

## Project layout (for the curious)

```
apex/
  index.html          app shell + iOS install meta tags
  package.json        dependencies and the build scripts
  vite.config.js      build config + PWA/manifest settings
  src/
    main.jsx          boots the React app
    App.jsx           the entire app (all features)
    index.css         page background / full-height setup
  public/
    icon-192.png      app icons (home screen)
    icon-512.png
    apple-touch-icon.png
    favicon.svg
```

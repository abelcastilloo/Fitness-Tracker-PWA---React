# APEX

A fitness tracker I built for myself because I got tired of paying for ones that barely did anything.

If you look at most workout and macro apps, what they actually do is pretty simple: you log your sets, you count your protein, you tap a box when you finish. Useful stuff, but not complicated. What bugged me was being asked for $10 a month to do it. So one weekend I decided to just build my own, and this is the result — everything I actually use, none of the paywalls, and it costs nothing to run.

It installs to your phone's home screen like a normal app and works completely offline. No account, no servers, no subscription. Everything you log stays on your own phone.

## What it does

- Logs workouts set by set — reps, weight, and a rest timer that starts on its own when you check off a set. It also shows your numbers from last time so you know what to beat.
- Runs your split for you. You tell it your rotation (mine's Push / Pull / Legs / Upper / Lower) and it tells you what to train that day, moving to the next one every time you finish a session.
- Tracks calories and macros against daily targets, with a water tracker you can set to whatever your own bottle size is.
- Has a macro calculator: put in your stats and your goal weight by a certain date, and it figures out the calories and protein / carbs / fat you should be hitting to get there.
- Keeps progress photos tagged by the date you took them, so you can actually watch things change over time.

## How it's built

It's a React app with no UI libraries — every component and the whole dark theme is hand-built. Vite bundles it and turns it into an installable PWA. There's no backend anywhere: normal data lives in your browser's localStorage and progress photos go into IndexedDB, so nothing ever leaves your device. That's also the reason it can stay free.

## Running it yourself

You'll need [Node.js](https://nodejs.org). Then, from the project folder:

```bash
npm install
npm run build
```

That creates a `dist` folder, which is the finished app. Drop that folder onto any static host (I used Netlify's drag-and-drop page), open the link on your phone, and choose "Add to Home Screen." That's it.

If you just want to poke at it on your computer first, `npm run dev` and open the link it prints.

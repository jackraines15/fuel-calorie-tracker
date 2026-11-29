# Fuel: calorie & macro tracker

A personal calorie tracker that installs on your iPhone home screen and works offline. Everything you log stays on your phone.

## Features

- **Diary**: log meals by day (Breakfast, Lunch, Dinner, Snacks; renameable), with a calorie ring and protein/carbs/fat bars against your target.
- **Food search**: USDA FoodData Central (generic and US branded foods) and Open Food Facts (packaged foods worldwide). Household portions like "1 banana (126 g)" when available.
- **Barcode scanning** with the phone camera, plus typing the number in by hand. Foods that aren't found can be created with the barcode attached, so they scan instantly next time.
- **Custom foods** entered from a nutrition label, with optional gram weight so you can log in g or oz too.
- **Saved meals and recipes**: build from ingredients and set how many servings a batch makes. Log one in a tap, or turn any diary meal into a saved meal.
- **Quick add** for calories and macros with no food attached.
- **Goal calculator**: Mifflin–St Jeor resting burn, activity level and a weekly loss or gain rate turn into a calorie target. Macros can be set protein-first (g per lb) or as a % split.
- **Day types**: separate targets for, say, Training and Rest days, set on a weekly schedule, with one-off changes for any single date.
- **Meal planner**: a week view with projected totals against each day's target. Future days are logged as *planned* and ticked off as you eat. You can copy a day or repeat last week.
- **Progress**: weight trend (7-day average), calories against target, average macros, and a **real-world calorie burn estimate** worked out from your logs and weight trend.
- **Backup/restore** to a JSON file (Files, iCloud Drive or AirDrop). Light and dark mode.

## Run it locally

```powershell
npm install
npm run dev
```

Open the address it prints. `npm run dev:phone` also serves it on your Wi‑Fi so you can open it on your iPhone. That's fine for a quick look, but the camera and offline mode only work over https (see below).

`npm test` runs the unit tests. `npm run build` makes the production version in `dist/`.

## Put it on your iPhone

The app has to be served over **https** for the camera and offline support to work. The easiest free option is GitHub Pages:

1. Create a GitHub repository and push this folder to its `main` branch.
2. In the repo, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) builds and publishes the app on every push. The address will be `https://<your-username>.github.io/<repo-name>/`.
4. On your iPhone, open that address in **Safari**, tap **Share → Add to Home Screen**, then open it from the new icon.

Note: GitHub Pages on a free account needs the repository to be public. That publishes the app's *code*, not your data, which never leaves your phone. Netlify or Cloudflare Pages work too: point them at the repo with build command `npm run build` and output folder `dist`.

## Food database key (recommended)

USDA's shared `DEMO_KEY` only allows a handful of searches per hour. Get a free personal key at <https://fdc.nal.usda.gov/api-key-signup> (it's emailed to you), then paste it in **Goals → ⚙︎ Settings → Food database**. Open Food Facts needs no key.

## Your data

- Stored in the browser's IndexedDB on your phone. Nothing is uploaded anywhere.
- Opening the app from the Home Screen icon keeps Safari from clearing its storage. Still, use **Settings → Back up to a file** now and then, especially before switching phones.

## Project layout

```
src/
  App.tsx              tab bar + screen stack
  db.ts / data.ts      local database (Dexie/IndexedDB) and all writes
  hooks.ts             live queries (targets, entries, adaptive TDEE)
  lib/                 pure logic: nutrition math, TDEE, dates, units, food APIs (unit tested)
  screens/             Diary, AddFood, FoodDetail, Barcode, FoodEditor, MealEditor,
                       Library, Plan, Progress, Goals, Calculator, Settings
  charts.tsx           SVG weight and calorie charts with tap-to-inspect
  ui.tsx               shared components (rows, fields, sheets, ring, macro bars)
public/favicon.svg     app icon source (`npm run icons` regenerates the PNGs)
```

Food data: USDA FoodData Central; Open Food Facts (Open Database License).

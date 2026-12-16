# GardenPlanner AI

Design a garden in an overhead plan or an illustrated isometric view. Try different layouts, check placement against sun and spacing needs, and play through the growing season.

![GardenPlanner AI showing the editable Portland example with raised beds, a plant palette and the growth simulator](docs/planner.png)

## Try it locally

Use Node.js 24 and npm. A fresh checkout opens an editable 24 × 18 ft example. It works without a database or AI key.

```sh
npm ci
npm run dev
```

Visit [localhost on port 3000](http://localhost:3000). To serve the production build, run `npm run build` and then `npm start`. Express serves the web application and the API on the same port.

Local mode saves plans and custom plants in this browser. Anyone using the same browser profile can see them. User-selected locations last until reload in local mode. Use Supabase for private multi-user access. Local plans and account plans are separate.

## Plan a garden

1. Open **My gardens** to make a blank layout or duplicate the example. Click the location below the garden name to edit dimensions, season and spring frost date.
2. Open **Build** to add beds, pots, fences, paths, arches, trellises, buildings and other structures. Use **Decor** for trees, shrubs, benches and garden accessories. Click a card and then a spot in the garden, or drag the card onto the canvas. Hold Shift while placing to repeat.
3. Drag any item to move it. Select it to edit measurements, rotate, copy the type or remove it. Moving or rotating a bed carries the plants inside. The layers button lists every item and helps you select overlapping objects. Use the ruler to measure between two points. The grid shows feet and snaps placement to half-foot steps. Undo and redo also support Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z.
4. Pick a plant and click **Suggest a spot** to preview a free location that meets its light and spacing needs. Confirm with **Plant here** or place it manually. Select a planted crop to set its outdoor planting date and measured sun hours. The sun button estimates direct light for the date on the timeline.
5. Press Play to start near the first planting. Scrub to inspect a date or change the playback speed. The calendar lists indoor starts, outdoor dates and estimated harvests or blooms.
6. Select a raised bed, set its dimensions, wood and height, and apply changes. **Generate cut sheet** makes an open-bottom rectangular planter plan with butt joints, lumber counts, fasteners, soil volume, CSV download and a print view for PDF. Verify measurements and bracing before construction.

## Start from an address

In **New garden** or **Garden settings**, enter an address, city or decimal latitude and longitude. Confirm a search result. Choose **Estimate last frost** to use historical daily lows, or enter the date from a local gardening guide.

Set the desired garden dimensions before selecting **Load USGS aerial**. Click the image to position the outline over the intended plot, then select **Use selected area**. Alternatively, upload a north-up JPEG, PNG or WebP covering exactly the entered dimensions. For reliable results use a clear, recent overhead plan you have permission to share.

Connect a model that accepts images in **Settings** before starting if you want AI detection. **Detect layout with AI** submits the selected image and displays proposed features for review. Remove incorrect boxes or mark two opposite corners to trace features manually. Saving adds the reviewed items. Change positions and heights in the editor.

The app uses public U.S. aerial imagery from USGS and USDA (The National Map NAIP). It does not scrape Google Earth or require a Google account. Coverage, resolution, date and geocoding accuracy vary. Outside coverage, use the upload option. Imagery cannot establish property lines, buried utilities or precise dimensions. Confirm all boundaries and obstacles on site.

## Deploy on Render with Supabase

1. Create or select a Supabase project. In the Supabase SQL Editor run [the initial SQL migration](supabase/migrations/20261216182528_private_gardens.sql) once. It creates `public.garden_workspaces`, explicit grants and an owner-only row-level security policy. The Data API must expose the public schema.
2. Enable email and password authentication in Supabase. Configure confirmation email delivery and production SMTP. Retrieve the project URL and **publishable** API key from the project connection settings. The browser uses this public client configuration. Never supply a secret or service-role key.
3. In Render choose **New → Blueprint** and connect this repository. [render.yaml](render.yaml) defines one Node web service on the free plan. Supply the project URL and publishable key when prompted. The server uses Render’s `PORT`, and `/healthz` checks the running process.
4. Set **Authentication → URL Configuration → Site URL** in Supabase to the HTTPS Render origin. Allow that origin as a redirect URL for email confirmation and password recovery. Add the local origin as well when developing against this project.
5. Sign up, confirm the email, save a garden, and reload. Check a second account for isolation. Use **Settings** to sign out on shared devices.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Project HTTPS URL |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `REQUIRE_AUTH` | `true` for a hosted service. Missing credentials stop startup on Render. |
| `PORT` | Optional for development, defaults to 3000 |

For local account testing copy [.env.example](.env.example) to `.env` and set both Supabase variables. All environment settings load at server startup. The repository contains no project credentials.

## AI and privacy

- **Settings** accepts an OpenAI, Anthropic or OpenRouter key and editable model ID. Use an API account with access to the chosen model. Provider usage can incur charges. The key stays in tab memory until cleared, reloaded or signed out. The server forwards it only to the selected provider for individual requests. Use HTTPS and disable request body logging in any additional proxy or monitoring system.
- **Ask AI** uses built-in gardening rules without a key. With a key it sends recent chat, planting dates, forecast, hemisphere, dimensions and up to 350 layout items with sunlight estimates. The app leaves the garden name, address and coordinates out of this context. Anything typed in chat, including personal information, goes to the provider. Chat history is per garden in tab memory.
- **Add custom plant** accepts manual values or looks up a name using GBIF and Wikipedia before the model drafts a guide. Review the values, choose the closest of 16 illustrations and save to the private library. Search results help identify the plant. Growing advice is model-generated and should be checked against the seed packet or local extension guidance.
- Address searches go to Photon. Street address text is discarded. With Supabase the selected coordinates and locality are stored in the owner’s garden. Open-Meteo receives rounded coordinates for weather and frost history. USGS receives the selected area for aerial lookup. Uploaded plans and aerial images are temporary. Only explicit AI detection sends image data to the AI service.
- Supabase Auth manages sessions. The database stores a versioned JSON collection per owner, including custom plants. Saves compare the last revision to prevent stale tabs from overwriting changes. If a conflict appears, use the JSON export to preserve the local copy before reloading. Exports may include private locations.

## How the estimates work

The renderer combines projected geometry and illustrated plant sprites. 2D and 3D share the same dimensions. Crop illustrations are sized for readability. The simulation uses each crop’s outdoor planting date, growth stages and days to maturity. Mature crops stay visible so you can inspect the layout. The simulator does not predict yield, disease, losses or the effects of a specific season’s weather.

Sun estimates sample the sun path every 30 minutes against modeled solid obstacles and tree crowns. Plans without a location use 40° N. Cloud cover, terrain, neighboring objects outside the plan and shade from individual crops are omitted. Use measured sun hours when available.

Frost history uses the 75th percentile of the last spring freeze in the past five complete years with recorded freezes. The ten-day forecast checks upcoming nighttime lows and precipitation. Adjust for soil temperature, microclimate and cultivar. Planting schedules use feet, inches and °F.

## Verification and services

```sh
npm run check
npm run build
npm test
npx playwright install chromium
npm run test:ui
```

To run with an installed browser, set `CHROMIUM_PATH` to its executable. Tests use PGlite for the SQL policy and simulated service responses for provider and account flows. They do not require API credits or a hosted project.

The frontend uses React, TypeScript, Vite, Canvas, Lucide and [DM Sans](public/DM-Sans-LICENSE.txt). The Express server validates API inputs, checks the Supabase session when configured and limits requests per IP. Review traffic limits, licensing and privacy terms before production use, especially for commercial hosting. The default public endpoints are suited to development and small-scale personal use.

- [Photon](https://github.com/komoot/photon) and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
- [USGS National Map aerial imagery](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer)
- [Open-Meteo weather data](https://open-meteo.com/) and [terms](https://open-meteo.com/en/terms)
- [GBIF species search](https://www.gbif.org/) and [Wikipedia](https://www.wikipedia.org/)

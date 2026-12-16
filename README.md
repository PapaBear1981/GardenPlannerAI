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

1. In **My gardens → New garden**, enter a full street address including city and state or ZIP code. Select a result to load the site. You can also paste decimal latitude and longitude from a pin or choose **Use my location** on site. For an existing blank plan, click the location under the garden name and choose **Map this location** or enter the address again. You can still start without a location.
2. Check the cross marking the search result and the white outline. The default 110 × 150 ft area is a starting view. Set the east–west and north–south dimensions and click the map to move the outline over the yard. A **Mapped address** has an address point. An **Estimated along the street** result uses a U.S. Census street range and may put the marker near the road. A **Street or area only** result has no matched house number. Use **Show wider area**, click the yard and choose **Zoom in on selection** to fine-tune the view.
3. Review the features in the outline. The app imports available building footprints, fence and wall segments, trees, ponds and pools. It also samples ground elevations and checks for U.S. aerial imagery. **Create garden** brings the selected area into the planner. This works without AI credentials.
4. Switch between **2D** and **3D**. Toggle the reference photo with **Aerial**, or click the relief value for elevation contours. Use the ruler for horizontal distance and elevation change. Click any building or fence to move, resize, rotate or remove it. Check the estimated heights against actual measurements before relying on shadows.
5. To fill in gaps, choose **Trace a fence on this area** and click the two endpoints. For other features, choose **Use selected area** or **Trace selected area** and mark opposite corners. You can also open the saved garden’s settings and use **Trace more site features**. Refreshing the site replaces prior map imports, including edits to them. Other garden items retain their positions relative to the northwest corner, subject to the new dimensions. Duplicate a plan first to compare versions.

**If search gets interrupted**, the app keeps your entry in the open form and retries once after a temporary connection failure. If you see **Reopen GardenPlanner**, open it in a new tab, sign in if prompted, then return to the original tab and choose **Retry search**. For a request limit, wait the indicated time. If the street lookup remains unavailable, paste coordinates from a map pin into the address box.

**Optional image detection.** Connect a vision-capable model in **Settings** to use **Find more features with AI** on the selected area. The model can suggest additional structures, trees, paths, beds and fence sections. Review the results before saving. You can upload a north-up JPEG, PNG or WebP covering the entered dimensions in place of the map preview. Use an image you have permission to share.

**Accuracy.** The outline is a planning area. Verify property lines, distances, utilities and obstacles on site. Public coverage and imagery dates vary. Fences and individual trees are frequently absent. Roof styles, windows and doors are illustrations. Heights come from available map attributes or editable defaults. Elevation comes from USGS 3DEP where available, with Mapzen terrain tiles as a fallback. Contours show estimated relief relative to the lowest sampled point. Terrain models can miss small slopes, garden beds, drainage features or retaining walls. The 3D view compresses very steep slopes to keep the ground selectable. The ruler retains the sampled values.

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
- **Ask AI** uses built-in gardening rules without a key. With a key it sends recent chat, planting dates, forecast, hemisphere, dimensions and up to 350 layout items with sunlight estimates, relative ground heights and fence endpoints. The app leaves the garden name, address and coordinates out of this context. Anything typed in chat, including personal information, goes to the provider. Chat history is per garden in tab memory.
- **Add custom plant** accepts manual values or looks up a name using GBIF and Wikipedia before the model drafts a guide. Review the values, choose the closest of 16 illustrations and save to the private library. Search results help identify the plant. Growing advice is model-generated and should be checked against the seed packet or local extension guidance.
- Address searches use Photon and OpenStreetMap. For U.S. addresses missing a match, the server can query the U.S. Census Geocoder and check nearby Overture address points. The application discards street address text. The browser handles pasted pin coordinates locally and asks permission for device location only when you click **Use my location**. Selecting a location sends the point to the server for mapping. With Supabase the selected coordinates and locality are stored in the owner’s garden. Open-Meteo receives rounded coordinates for weather and frost history. USGS receives the selected U.S. area for imagery and elevation lookups. Public map providers receive requests for the relevant tiles or archive byte ranges. Relative shapes and elevation samples save with the garden and may be recognizable. Local mode drops user-entered coordinates on reload. Images stay in memory and are excluded from database rows and exports. The app can request a fresh aerial for a saved account location. Only explicit AI detection sends image data to the AI service.
- Supabase Auth manages sessions. The database stores a versioned JSON collection per owner, including custom plants. Saves compare the last revision to prevent stale tabs from overwriting changes. If a conflict appears, use the JSON export to preserve the local copy before reloading. Exports may include private locations.

## How the estimates work

The renderer combines projected geometry and illustrated plant sprites. 2D and 3D share the same dimensions. Crop illustrations are sized for readability. The simulation uses each crop’s outdoor planting date, growth stages and days to maturity. Mature crops stay visible so you can inspect the layout. The simulator does not predict yield, disease, losses or the effects of a specific season’s weather.

Sun estimates sample the sun path every 30 minutes against modeled solid obstacles and tree crowns. Plans without a location use 40° N. The calculation uses mapped outlines, fence directions and the difference in ground elevation between a planting and an obstacle. It omits distant terrain shadows, cloud cover, features outside the plan and shade from individual crops. Use measured sun hours when available.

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
- [U.S. Census Geocoder](https://geocoding.geo.census.gov/) and [address range methodology](https://www.census.gov/programs-surveys/geography/technical-documentation/complete-technical-documentation/census-geocoder.html)
- [Overture Maps Foundation data and attribution](https://docs.overturemaps.org/attribution/) including © OpenStreetMap contributors and [Microsoft building footprints](https://github.com/microsoft/USBuildingFootprints)
- [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program) and [Mapzen terrain tiles and source licenses](https://registry.opendata.aws/terrain-tiles/)
- [USGS National Map aerial imagery](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer)
- [Open-Meteo weather data](https://open-meteo.com/) and [terms](https://open-meteo.com/en/terms)
- [GBIF species search](https://www.gbif.org/) and [Wikipedia](https://www.wikipedia.org/)

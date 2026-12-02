# Bulk-importing courts

`importCourts.mjs` pulls real venues (with coordinates) from the Google Places
API (New) and writes them to the `courts` collection in Firestore. Because a
court is verified purely by having latitude/longitude, every imported court is
verified automatically.

## One-time setup

1. **Places API** — in the Google Cloud project that has billing enabled, enable
   **Places API (New)** and create an API key. This can be the same project as
   your Maps key.
2. **Service account** — in the Firebase console for `scoreboard-app-29148`, go
   to _Project settings → Service accounts → Generate new private key_ and save
   the JSON somewhere outside the repo (or it is git-ignored if kept as
   `serviceAccountKey.json`).
3. **Env file** — create a `.env` in the repo root (git-ignored):

   ```
   GOOGLE_MAPS_API_KEY=your-places-api-key
   GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/serviceAccountKey.json
   IMPORT_ACTOR_UID=google-places-import
   ```

4. **Search config** — copy the example and edit it for your sports/regions:

   ```
   cp scripts/courts-import.example.json scripts/courts-import.json
   ```

   Each search has a `textQuery` (e.g. `"badminton courts in North London, UK"`),
   an optional `includedType` (e.g. `sports_complex`), and `maxPages` (each page
   is up to 20 results, max 3 pages ≈ 60 results per query).

   Optionally set `excludeNameKeywords` (top-level array) to skip results whose
   name contains any of those terms — shops, stringing services, street names,
   etc. If omitted, a sensible default list is used (stringing, restring,
   decathlon, sports direct, padel, mews, …).

## Running

Preview what would be imported (no writes):

```
node --env-file=.env scripts/importCourts.mjs --dry-run
```

Import for real:

```
node --env-file=.env scripts/importCourts.mjs
```

The script de-duplicates against courts already in Firestore by Google place id
and by name + proximity (`dedupeRadiusMeters`, default 200 m), so it is safe to
re-run and to extend the config over time. Imported courts store their
`googlePlaceId` so future runs skip them.

## City imports (one config per city)

Each ladder city has its own config in `scripts/court-imports/<city>.json`:

- `area` — `{ south, west, north, east }` box every search is restricted to
  (a search may set its own `area`, e.g. one district of a large city).
- `countryCode` — drop results outside this country (e.g. Malmö near
  Copenhagen). `regionCode` biases results; `languageCode` defaults to `en` so
  city and country names are stored in English.
- `importBatch` — stored on every imported court, so one city's import can be
  found (and removed) as a group.
- `extraExcludeNameKeywords` — added to the default name filter (local words for
  pools, offices, and so on).
- `excludePlaceIds` / `nameOverrides` — review decisions: duplicates (a club and
  the hall it plays in), non-courts, and clearer names.

Places results vary slightly between runs, so review once and write exactly the
reviewed list:

```
node --env-file=.env scripts/importCourts.mjs --dry-run \
  --config scripts/court-imports/copenhagen.json \
  --out scripts/court-imports/copenhagen.reviewed.json
# edit the config's excludePlaceIds / nameOverrides, re-run, then:
node --env-file=.env scripts/importCourts.mjs \
  --config scripts/court-imports/copenhagen.json \
  --from scripts/court-imports/copenhagen.reviewed.json
```

To undo a city's import, delete its batch. Courts that a ladder (`courtIds`) or
league/tournament (`location.courtId`) uses are kept and listed; remove them
from the Courts admin page once nothing uses them.

```
node --env-file=.env scripts/importCourts.mjs --delete-batch copenhagen-2026-12 --dry-run
node --env-file=.env scripts/importCourts.mjs --delete-batch copenhagen-2026-12
```

`--from` makes no Places requests; it skips courts already in Firestore.

## Notes

- Places billing applies per request — Text Search is a paid SKU. A few dozen
  queries is inexpensive; check your Cloud billing if you plan large sweeps.
- Review the `--dry-run` output before writing. If a venue looks wrong, tighten
  the `textQuery` or remove it afterwards from the Courts admin page.

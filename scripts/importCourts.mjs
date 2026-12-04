/**
 * Bulk-import verified courts from the Google Places API (New) into Firestore.
 *
 * A court is "verified" purely by having latitude/longitude, and Places always
 * returns coordinates, so every imported court is verified.
 *
 * Setup (run from the repo root):
 *   1. Enable the "Places API (New)" in your Google Cloud project and create an
 *      API key. Put it in GOOGLE_MAPS_API_KEY.
 *   2. Create a Firebase service-account key (Project settings -> Service
 *      accounts -> Generate new private key) and point GOOGLE_APPLICATION_CREDENTIALS
 *      at the downloaded JSON file.
 *   3. Copy scripts/courts-import.example.json to scripts/courts-import.json and
 *      edit the searches for your sports and regions.
 *   4. Preview without writing:
 *        node --env-file=.env scripts/importCourts.mjs --dry-run
 *      Then write for real:
 *        node --env-file=.env scripts/importCourts.mjs
 *
 * Env vars:
 *   GOOGLE_MAPS_API_KEY            (required) Places API (New) key
 *   GOOGLE_APPLICATION_CREDENTIALS (required) path to service-account JSON
 *   IMPORT_ACTOR_UID              (optional) stored as submittedBy/verifiedBy
 *                                  (default "google-places-import")
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const PROJECT_ID = "scoreboard-app-29148";
const COURTS_COLLECTION = "courts";
const PLACES_ENDPOINT = "https://places.googleapis.com/v1/places:searchText";
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.addressComponents",
  "places.types",
  "nextPageToken",
].join(",");

const apiKey = process.env.GOOGLE_MAPS_API_KEY;
const actorUid = process.env.IMPORT_ACTOR_UID ?? "google-places-import";
const isDryRun = process.argv.includes("--dry-run");

const argValue = (flag) => {
  const index = process.argv.indexOf(flag);
  return index === -1 ? undefined : process.argv[index + 1];
};

const deleteBatchName = argValue("--delete-batch");

if (!apiKey && !deleteBatchName) {
  console.error("Missing GOOGLE_MAPS_API_KEY.");
  process.exit(1);
}

const configArg = argValue("--config");
const configPath = configArg
  ? resolve(process.cwd(), configArg)
  : resolve(scriptDir, "courts-import.json");
const config = deleteBatchName
  ? {}
  : JSON.parse(readFileSync(configPath, "utf8"));
const searches = Array.isArray(config.searches) ? config.searches : [];
const dedupeRadiusMeters =
  typeof config.dedupeRadiusMeters === "number"
    ? config.dedupeRadiusMeters
    : 200;
const languageCode = config.languageCode ?? "en";
const regionCode = config.regionCode;
const countryCode = config.countryCode
  ? String(config.countryCode).toUpperCase()
  : undefined;
const importBatch =
  typeof config.importBatch === "string" ? config.importBatch : undefined;
const excludedPlaceIds = new Set(
  Array.isArray(config.excludePlaceIds) ? config.excludePlaceIds : [],
);
const nameOverrides =
  config.nameOverrides && typeof config.nameOverrides === "object"
    ? config.nameOverrides
    : {};
const outPath = argValue("--out");
const fromPath = argValue("--from");

// Names containing any of these (case-insensitive) are skipped: shops,
// stringing/retail services, street names and non-badminton venues. Override
// via "excludeNameKeywords" in courts-import.json.
const DEFAULT_EXCLUDE_KEYWORDS = [
  "stringing",
  "restring",
  "stringer",
  "racket service",
  "racket players",
  "decathlon",
  "sports direct",
  "padel",
  "mews",
  "badminton close",
  "badminton group",
  "tennis",
  "lido",
  "stadium",
  "athletics",
];
const excludeKeywords = (
  Array.isArray(config.excludeNameKeywords)
    ? config.excludeNameKeywords
    : DEFAULT_EXCLUDE_KEYWORDS
)
  .concat(
    Array.isArray(config.extraExcludeNameKeywords)
      ? config.extraExcludeNameKeywords
      : [],
  )
  .map((keyword) => String(keyword).toLowerCase());

const isExcludedName = (courtName) => {
  const normalized = courtName.toLowerCase();
  return excludeKeywords.some((keyword) => normalized.includes(keyword));
};

// Google has no "badminton court" type, so exclude place types that are clearly
// not indoor court venues. Type-based (not name-based) so a venue with e.g.
// "Park" in its name is only dropped if Google actually types it as a park.
// Only genuinely-non-court types. Note: leisure centres are multi-sport and are
// often typed swimming_pool/stadium/gym alongside their badminton courts, so
// those types are NOT excluded — otherwise real badminton venues get dropped.
const DEFAULT_EXCLUDE_TYPES = [
  "park",
  "national_park",
  "dog_park",
  "playground",
  "tourist_attraction",
  "store",
  "sporting_goods_store",
  "shopping_mall",
  "historical_landmark",
  "lodging",
  "hotel",
  "place_of_worship",
];
const excludeTypes = new Set(
  (Array.isArray(config.excludePlaceTypes)
    ? config.excludePlaceTypes
    : DEFAULT_EXCLUDE_TYPES
  ).map((placeType) => String(placeType).toLowerCase()),
);

const hasExcludedType = (types) =>
  (types ?? []).some((placeType) =>
    excludeTypes.has(String(placeType).toLowerCase()),
  );

if (searches.length === 0 && !deleteBatchName) {
  console.error("No searches configured in scripts/courts-import.json.");
  process.exit(1);
}

// Build a human-readable court document id matching the Court Champs mobile app
// convention (`courtName-city-country-uniqueId`). Firestore ids may not contain
// "/", so runs of whitespace/path characters collapse to a single hyphen.
const ID_SUFFIX_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const toIdSegment = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[/\\\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
const randomSuffix = () =>
  Array.from({ length: 5 }, () =>
    ID_SUFFIX_CHARS.charAt(Math.floor(Math.random() * ID_SUFFIX_CHARS.length)),
  ).join("");
const generateCourtId = ({ courtName, location }) =>
  [
    toIdSegment(courtName),
    toIdSegment(location.city),
    toIdSegment(location.country),
  ]
    .filter((segment) => segment.length > 0)
    .concat(randomSuffix())
    .join("-");

const findComponent = (components, type) =>
  (components ?? []).find((component) =>
    (component.types ?? []).includes(type),
  );

const toCourtLocation = (place) => {
  const components = place.addressComponents ?? [];
  const cityComponent =
    findComponent(components, "postal_town") ??
    findComponent(components, "locality") ??
    findComponent(components, "administrative_area_level_2");
  const postCodeComponent = findComponent(components, "postal_code");
  const countryComponent = findComponent(components, "country");

  return {
    address: place.formattedAddress ?? "",
    city: cityComponent?.longText ?? "",
    country: countryComponent?.longText ?? "",
    countryCode: countryComponent?.shortText ?? "",
    postCode: postCodeComponent?.longText ?? "",
    latitude: place.location?.latitude ?? null,
    longitude: place.location?.longitude ?? null,
  };
};

const distanceMeters = (first, second) => {
  const earthRadius = 6371000;
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(second.latitude - first.latitude);
  const deltaLng = toRadians(second.longitude - first.longitude);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(first.latitude)) *
      Math.cos(toRadians(second.latitude)) *
      Math.sin(deltaLng / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(a));
};

const toRectangle = (area) =>
  area
    ? {
        rectangle: {
          low: { latitude: area.south, longitude: area.west },
          high: { latitude: area.north, longitude: area.east },
        },
      }
    : undefined;

const searchPlaces = async ({ textQuery, includedType, maxPages, area }) => {
  const collected = [];
  let pageToken;
  const pageLimit = typeof maxPages === "number" ? maxPages : 3;
  const locationRestriction = toRectangle(area ?? config.area);

  for (let page = 0; page < pageLimit; page += 1) {
    const body = { textQuery, pageSize: 20, languageCode };
    if (regionCode) {
      body.regionCode = regionCode;
    }
    if (locationRestriction) {
      body.locationRestriction = locationRestriction;
    }
    if (includedType) {
      body.includedType = includedType;
    }
    if (pageToken) {
      body.pageToken = pageToken;
    }

    const response = await fetch(PLACES_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Places request failed (${response.status}): ${detail}`);
    }

    const payload = await response.json();
    collected.push(...(payload.places ?? []));

    pageToken = payload.nextPageToken;
    if (!pageToken) {
      break;
    }
    // The next_page_token needs a brief moment before it becomes valid.
    await new Promise((resolvePause) => setTimeout(resolvePause, 2000));
  }

  return collected;
};

const run = async () => {
  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();

  console.log("Loading existing courts for de-duplication…");
  const existingSnapshot = await db.collection(COURTS_COLLECTION).get();
  const existingPlaceIds = new Set();
  const existingPoints = [];
  existingSnapshot.forEach((courtDoc) => {
    const data = courtDoc.data();
    if (typeof data.googlePlaceId === "string") {
      existingPlaceIds.add(data.googlePlaceId);
    }
    const latitude = data.location?.latitude;
    const longitude = data.location?.longitude;
    if (typeof latitude === "number" && typeof longitude === "number") {
      existingPoints.push({
        name: (data.courtName ?? "").trim().toLowerCase(),
        latitude,
        longitude,
      });
    }
  });
  console.log(`Found ${existingSnapshot.size} existing courts.`);

  const seenPlaceIds = new Set();
  const toCreate = [];

  if (fromPath) {
    const reviewed = JSON.parse(
      readFileSync(resolve(process.cwd(), fromPath), "utf8"),
    );
    console.log(`Using ${reviewed.length} reviewed courts from ${fromPath}.`);
    reviewed.forEach((court) => {
      if (
        existingPlaceIds.has(court.placeId) ||
        excludedPlaceIds.has(court.placeId) ||
        seenPlaceIds.has(court.placeId)
      ) {
        return;
      }
      seenPlaceIds.add(court.placeId);
      toCreate.push({
        ...court,
        courtName: nameOverrides[court.placeId] ?? court.courtName,
      });
    });
  }

  for (const search of fromPath ? [] : searches) {
    console.log(`Searching: ${search.textQuery}`);
    const places = await searchPlaces(search);
    console.log(`  ${places.length} results`);

    for (const place of places) {
      const placeId = place.id;
      const location = toCourtLocation(place);
      const courtName = nameOverrides[placeId] ?? place.displayName?.text ?? "";

      if (
        !placeId ||
        !courtName ||
        typeof location.latitude !== "number" ||
        typeof location.longitude !== "number"
      ) {
        continue;
      }
      if (isExcludedName(courtName) || hasExcludedType(place.types)) {
        continue;
      }
      if (excludedPlaceIds.has(placeId)) {
        continue;
      }
      if (countryCode && location.countryCode.toUpperCase() !== countryCode) {
        continue;
      }
      if (seenPlaceIds.has(placeId) || existingPlaceIds.has(placeId)) {
        continue;
      }

      const isNearDuplicate = existingPoints.some(
        (point) =>
          point.name === courtName.trim().toLowerCase() &&
          distanceMeters(point, location) <= dedupeRadiusMeters,
      );
      if (isNearDuplicate) {
        continue;
      }

      seenPlaceIds.add(placeId);
      toCreate.push({ courtName, location, placeId, types: place.types ?? [] });
    }
  }

  console.log(`\n${toCreate.length} new courts to import.`);
  toCreate.forEach((court) =>
    console.log(
      `  • ${court.courtName} — ${court.location.city}  [${court.types.join(", ")}]  ${court.placeId}`,
    ),
  );

  if (outPath) {
    writeFileSync(
      resolve(process.cwd(), outPath),
      `${JSON.stringify(toCreate, null, 2)}\n`,
    );
    console.log(`\nWrote ${toCreate.length} courts to ${outPath}.`);
  }

  if (isDryRun) {
    console.log("\nDry run — nothing written.");
    return;
  }
  if (toCreate.length === 0) {
    return;
  }

  let batch = db.batch();
  let pending = 0;
  for (const court of toCreate) {
    const courtRef = db
      .collection(COURTS_COLLECTION)
      .doc(generateCourtId(court));
    batch.set(courtRef, {
      courtName: court.courtName,
      location: court.location,
      verified: true,
      submittedBy: actorUid,
      verifiedBy: actorUid,
      verifiedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      googlePlaceId: court.placeId,
      ...(importBatch ? { importBatch } : {}),
    });
    pending += 1;
    if (pending === 400) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  }
  if (pending > 0) {
    await batch.commit();
  }

  console.log(`\nImported ${toCreate.length} courts.`);
};

const collectReferencedCourtIds = async (db) => {
  const referenced = new Set();
  const ladders = await db.collection("ladders").select("courtIds").get();
  ladders.forEach((ladderDoc) => {
    (ladderDoc.get("courtIds") ?? []).forEach((courtId) =>
      referenced.add(courtId),
    );
  });
  for (const collectionName of ["leagues", "tournaments"]) {
    const competitions = await db
      .collection(collectionName)
      .select("location.courtId")
      .get();
    competitions.forEach((competitionDoc) => {
      const courtId = competitionDoc.get("location.courtId");
      if (typeof courtId === "string") {
        referenced.add(courtId);
      }
    });
  }
  return referenced;
};

const deleteBatch = async () => {
  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();

  const snapshot = await db
    .collection(COURTS_COLLECTION)
    .where("importBatch", "==", deleteBatchName)
    .get();
  const referenced = await collectReferencedCourtIds(db);
  const inUse = snapshot.docs.filter((courtDoc) => referenced.has(courtDoc.id));
  const toDelete = snapshot.docs.filter(
    (courtDoc) => !referenced.has(courtDoc.id),
  );

  console.log(
    `${snapshot.size} courts in batch "${deleteBatchName}": ${toDelete.length} to delete, ${inUse.length} kept because a ladder or competition uses them.`,
  );
  inUse.forEach((courtDoc) =>
    console.log(
      `  kept (in use) • ${courtDoc.get("courtName")}  ${courtDoc.id}`,
    ),
  );
  toDelete.forEach((courtDoc) =>
    console.log(`  delete • ${courtDoc.get("courtName")}  ${courtDoc.id}`),
  );

  if (isDryRun) {
    console.log("\nDry run — nothing deleted.");
    return;
  }
  for (let start = 0; start < toDelete.length; start += 400) {
    const batch = db.batch();
    toDelete
      .slice(start, start + 400)
      .forEach((courtDoc) => batch.delete(courtDoc.ref));
    await batch.commit();
  }
  console.log(`\nDeleted ${toDelete.length} courts.`);
};

(deleteBatchName ? deleteBatch() : run()).catch((error) => {
  console.error(error);
  process.exit(1);
});

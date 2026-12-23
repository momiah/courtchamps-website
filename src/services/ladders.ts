import {
  collection,
  deleteField,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  orderBy,
  query,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import { db } from "../firebase/config";
import {
  DISPUTES_COLLECTION,
  Dispute,
  GenderType,
  GENDER_TYPE,
  Ladder,
  LadderInput,
  LadderMatch,
  LADDER_PRE_REGISTRATION_STATUS,
  LADDER_PRE_REGISTRATIONS_COLLECTION,
  LADDER_STATUS,
  LadderType,
  PayoutStructure,
  LADDER_TYPE,
  Report,
  REPORTS_COLLECTION,
} from "courtchamps-shared/types";
import { normalizeLadderStatus } from "courtchamps-shared/helpers";
import { deriveLadderDates, getLadderName } from "courtchamps-shared/helpers";
import { buildLadderActivity, LadderActivity } from "../utils/ladderActivity";

/** What the admin form saves: `name` is worked out from the city and title. */
export type LadderFormInput = Omit<LadderInput, "name">;

const LADDERS_COLLECTION = "ladders";
const LADDER_MATCHES_SUBCOLLECTION = "ladderMatches";

interface LadderDocumentData {
  name?: string;
  description?: string;
  image?: string;
  region?: string;
  city?: string;
  countryCode?: string;
  ladderType?: string;
  genderType?: string;
  courtIds?: string[];
  status?: string;
  registrationOpensAt?: Timestamp | null;
  registrationClosesAt?: Timestamp | null;
  seasonStartsAt?: Timestamp | null;
  playoffStartsAt?: Timestamp | null;
  entryFee?: number;
  currencyType?: string;
  payoutStructure?: string;
  minRank?: number;
  maxPlayers?: number;
  startAtEntrants?: number;
  eligibilityRadiusMiles?: number;
  seasonStartedAt?: Timestamp | null;
  participantCount?: number;
  prizesDistributed?: boolean;
  createdBy?: string;
  createdAt?: Timestamp | null;
  updatedBy?: string;
  updatedAt?: Timestamp | null;
}

const toDate = (value: Timestamp | null | undefined): Date =>
  value instanceof Timestamp ? value.toDate() : new Date(0);

const mapLadderDocument = (
  ladderId: string,
  data: LadderDocumentData,
): Ladder => ({
  ladderId,
  name: data.name ?? "",
  description: data.description ?? "",
  image: data.image ?? "",
  region: data.region ?? "",
  city: data.city ?? "",
  countryCode: data.countryCode ?? "",
  ladderType: (data.ladderType as LadderType) ?? LADDER_TYPE.SINGLES,
  genderType: (data.genderType as GenderType) ?? GENDER_TYPE.MIXED,
  courtIds: data.courtIds ?? [],
  status: normalizeLadderStatus(data.status),
  registrationOpensAt: toDate(data.registrationOpensAt),
  registrationClosesAt: toDate(data.registrationClosesAt),
  seasonStartsAt: toDate(data.seasonStartsAt),
  playoffStartsAt: toDate(data.playoffStartsAt),
  entryFee: data.entryFee ?? 0,
  currencyType: data.currencyType ?? "GBP",
  payoutStructure: data.payoutStructure as PayoutStructure,
  minRank: data.minRank ?? 0,
  maxPlayers: data.maxPlayers ?? 0,
  ...(typeof data.startAtEntrants === "number"
    ? { startAtEntrants: data.startAtEntrants }
    : {}),
  ...(typeof data.eligibilityRadiusMiles === "number"
    ? { eligibilityRadiusMiles: data.eligibilityRadiusMiles }
    : {}),
  ...(data.seasonStartedAt
    ? { seasonStartedAt: toDate(data.seasonStartedAt) }
    : {}),
  participantCount: data.participantCount ?? 0,
  prizesDistributed: data.prizesDistributed === true,
  createdBy: data.createdBy ?? "",
  createdAt: toDate(data.createdAt),
  updatedBy: data.updatedBy ?? "",
  updatedAt: toDate(data.updatedAt),
});

export const fetchLadders = async (): Promise<Ladder[]> => {
  const laddersQuery = query(
    collection(db, LADDERS_COLLECTION),
    orderBy("createdAt", "desc"),
  );
  const snapshot = await getDocs(laddersQuery);

  return snapshot.docs.map((ladderDocument) =>
    mapLadderDocument(
      ladderDocument.id,
      ladderDocument.data() as LadderDocumentData,
    ),
  );
};

export const countLaddersUsingCourt = async ({
  courtId,
}: {
  courtId: string;
}): Promise<number> => {
  const laddersQuery = query(
    collection(db, LADDERS_COLLECTION),
    where("courtIds", "array-contains", courtId),
  );
  const snapshot = await getCountFromServer(laddersQuery);
  return snapshot.data().count;
};

export const fetchLadder = async ({
  ladderId,
}: {
  ladderId: string;
}): Promise<Ladder | null> => {
  const ladderReference = doc(db, LADDERS_COLLECTION, ladderId);
  const snapshot = await getDoc(ladderReference);

  if (!snapshot.exists()) {
    return null;
  }

  return mapLadderDocument(snapshot.id, snapshot.data() as LadderDocumentData);
};

export const createLadder = async ({
  input,
  actorUserId,
  preRegistrationId,
}: {
  input: LadderFormInput;
  actorUserId: string;
  preRegistrationId?: string | null;
}): Promise<string> => {
  const derivedDates = deriveLadderDates(input.registrationOpensAt);
  const now = new Date();
  const ladderReference = doc(collection(db, LADDERS_COLLECTION));
  const batch = writeBatch(db);
  const { startAtEntrants, ...fields } = input;

  batch.set(ladderReference, {
    ...fields,
    ...(startAtEntrants ? { startAtEntrants } : {}),
    name: getLadderName(input),
    ...derivedDates,
    status: LADDER_STATUS.REGISTRATION_OPEN,
    participantCount: 0,
    prizesDistributed: false,
    createdBy: actorUserId,
    createdAt: now,
    updatedBy: actorUserId,
    updatedAt: now,
  });

  if (preRegistrationId) {
    batch.update(
      doc(db, LADDER_PRE_REGISTRATIONS_COLLECTION, preRegistrationId),
      {
        status: LADDER_PRE_REGISTRATION_STATUS.LAUNCHED,
        ladderId: ladderReference.id,
        updatedBy: actorUserId,
        updatedAt: now,
      },
    );
  }

  await batch.commit();
  return ladderReference.id;
};

export const updateLadder = async ({
  ladderId,
  input,
  actorUserId,
  registrationOpensChanged,
}: {
  ladderId: string;
  input: LadderFormInput;
  actorUserId: string;
  registrationOpensChanged: boolean;
}): Promise<void> => {
  const ladderReference = doc(db, LADDERS_COLLECTION, ladderId);
  const now = new Date();

  const derivedDates = registrationOpensChanged
    ? deriveLadderDates(input.registrationOpensAt)
    : {};

  const { startAtEntrants, ...fields } = input;

  await updateDoc(ladderReference, {
    ...fields,
    startAtEntrants: startAtEntrants ?? deleteField(),
    name: getLadderName(input),
    ...derivedDates,
    updatedBy: actorUserId,
    updatedAt: now,
  });
};

export const fetchLadderActivity = async ({
  ladder,
}: {
  ladder: Ladder;
}): Promise<LadderActivity> => {
  const [matchesSnapshot, disputesSnapshot, reportsSnapshot] =
    await Promise.all([
      getDocs(
        collection(
          db,
          LADDERS_COLLECTION,
          ladder.ladderId,
          LADDER_MATCHES_SUBCOLLECTION,
        ),
      ),
      getDocs(
        query(
          collection(db, DISPUTES_COLLECTION),
          where("ladderId", "==", ladder.ladderId),
        ),
      ),
      getDocs(
        query(
          collection(db, REPORTS_COLLECTION),
          where("ladderId", "==", ladder.ladderId),
        ),
      ),
    ]);

  return buildLadderActivity({
    ladder,
    matches: matchesSnapshot.docs.map(
      (matchDocument) => matchDocument.data() as LadderMatch,
    ),
    disputes: disputesSnapshot.docs.map(
      (disputeDocument) => disputeDocument.data() as Dispute,
    ),
    reports: reportsSnapshot.docs.map(
      (reportDocument) => reportDocument.data() as Report,
    ),
  });
};

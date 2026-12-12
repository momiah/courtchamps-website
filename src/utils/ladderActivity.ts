import {
  DISPUTE_STAGE,
  LADDER_MATCH_STATUS,
  LADDER_STATUS,
  REPORT_STATUS,
} from "courtchamps-shared/types";
import type {
  Dispute,
  Ladder,
  LadderMatch,
  Report,
} from "courtchamps-shared/types";
import { notificationTypes } from "courtchamps-shared/schema";
import {
  LADDER_PLAYOFF_START_DAYS,
  LADDER_REGISTRATION_CLOSE_DAYS,
  PLATFORM_FEE,
  calculateLadderPrizePool,
  getLadderEntrantsToStart,
  getLadderPlayoffStructureForRegistrations,
  isFillUpLadder,
  isLadderSeasonStarted,
} from "courtchamps-shared/helpers";

const APPROVED_GAME = notificationTypes.RESPONSE.APPROVED_GAME;
const PENDING_GAME = "Pending";
const DAY_MS = 24 * 60 * 60 * 1000;

export const isLadderLocked = (
  ladder: Pick<Ladder, "status" | "registrationOpensAt" | "participantCount">,
  now: Date = new Date(),
): boolean =>
  ladder.status !== LADDER_STATUS.REGISTRATION_OPEN ||
  ladder.participantCount > 0 ||
  ladder.registrationOpensAt.getTime() <= now.getTime();

export interface LadderMatchSummary {
  open: number;
  inProgress: number;
  completed: number;
  walkovers: number;
  cancelled: number;
  expired: number;
  gamesPlayed: number;
  gamesAwaitingApproval: number;
}

export const summarizeLadderMatches = (
  matches: Pick<LadderMatch, "matchStatus" | "games" | "walkover">[],
): LadderMatchSummary =>
  matches.reduce<LadderMatchSummary>(
    (summary, match) => {
      const games = match.games ?? [];
      return {
        open:
          summary.open +
          Number(match.matchStatus === LADDER_MATCH_STATUS.POSTED),
        inProgress:
          summary.inProgress +
          Number(match.matchStatus === LADDER_MATCH_STATUS.ACCEPTED),
        completed:
          summary.completed +
          Number(match.matchStatus === LADDER_MATCH_STATUS.COMPLETED),
        walkovers: summary.walkovers + Number(!!match.walkover),
        cancelled:
          summary.cancelled +
          Number(match.matchStatus === LADDER_MATCH_STATUS.CANCELLED),
        expired:
          summary.expired +
          Number(match.matchStatus === LADDER_MATCH_STATUS.EXPIRED),
        gamesPlayed:
          summary.gamesPlayed +
          games.filter((game) => game.approvalStatus === APPROVED_GAME).length,
        gamesAwaitingApproval:
          summary.gamesAwaitingApproval +
          games.filter(
            (game) => game.approvalStatus === PENDING_GAME && !!game.result,
          ).length,
      };
    },
    {
      open: 0,
      inProgress: 0,
      completed: 0,
      walkovers: 0,
      cancelled: 0,
      expired: 0,
      gamesPlayed: 0,
      gamesAwaitingApproval: 0,
    },
  );

export interface LadderActivity {
  entrants: number;
  maxEntrants: number;
  playoffSpots: number;
  matches: LadderMatchSummary;
  openDisputes: number;
  resolvedDisputes: number;
  pendingReports: number;
  entryFeesCollected: number;
  platformFees: number;
  prizePool: number;
  daysToPlayoffs: number | null;
  awaitingFillUp: boolean;
}

export const buildLadderActivity = ({
  ladder,
  matches,
  disputes,
  reports,
  now = new Date(),
}: {
  ladder: Pick<
    Ladder,
    | "participantCount"
    | "maxPlayers"
    | "entryFee"
    | "playoffStartsAt"
    | "status"
    | "startAtEntrants"
    | "seasonStartedAt"
  >;
  matches: Pick<LadderMatch, "matchStatus" | "games" | "walkover">[];
  disputes: Pick<Dispute, "stage">[];
  reports: Pick<Report, "status">[];
  now?: Date;
}): LadderActivity => {
  const entryFeesCollected =
    ladder.entryFee > 0 ? ladder.entryFee * ladder.participantCount : 0;
  const msToPlayoffs = ladder.playoffStartsAt.getTime() - now.getTime();

  return {
    entrants: ladder.participantCount,
    maxEntrants: ladder.maxPlayers,
    playoffSpots: getLadderPlayoffStructureForRegistrations(
      ladder.participantCount,
      ladder.maxPlayers,
    ).playoffSpots,
    matches: summarizeLadderMatches(matches),
    openDisputes: disputes.filter(
      (dispute) => dispute.stage !== DISPUTE_STAGE.RESOLVED,
    ).length,
    resolvedDisputes: disputes.filter(
      (dispute) => dispute.stage === DISPUTE_STAGE.RESOLVED,
    ).length,
    pendingReports: reports.filter(
      (report) => report.status === REPORT_STATUS.PENDING,
    ).length,
    entryFeesCollected,
    platformFees: entryFeesCollected * PLATFORM_FEE,
    prizePool: calculateLadderPrizePool({
      entryFee: ladder.entryFee,
      participantCount: ladder.participantCount,
    }).cash,
    daysToPlayoffs: msToPlayoffs > 0 ? Math.ceil(msToPlayoffs / DAY_MS) : null,
    awaitingFillUp: isAwaitingFillUp(ladder),
  };
};

type PhaseDateField =
  | "registrationOpensAt"
  | "seasonStartsAt"
  | "registrationClosesAt"
  | "playoffStartsAt";

export interface LadderPhaseDate {
  label: string;
  date: Date | null;
  daysAway: number | null;
  pending?: string;
}

type PhaseDateLadder = Pick<
  Ladder,
  "status" | "entryFee" | "startAtEntrants" | "seasonStartedAt" | PhaseDateField
>;

export const isAwaitingFillUp = (
  ladder: Pick<
    Ladder,
    "status" | "entryFee" | "startAtEntrants" | "seasonStartedAt"
  >,
): boolean => isFillUpLadder(ladder) && !isLadderSeasonStarted(ladder);

const afterSeasonStart = (days: number): string =>
  `${days} days after the season starts`;

const fillUpPendingDates = (
  ladder: PhaseDateLadder,
): Partial<Record<PhaseDateField, string>> => ({
  seasonStartsAt: `When ${getLadderEntrantsToStart(ladder)} join`,
  registrationClosesAt: afterSeasonStart(LADDER_REGISTRATION_CLOSE_DAYS),
  playoffStartsAt: afterSeasonStart(LADDER_PLAYOFF_START_DAYS),
});

const LADDER_PHASE_DATE_FIELDS: { label: string; field: PhaseDateField }[] = [
  { label: "Registration opens", field: "registrationOpensAt" },
  { label: "Season starts", field: "seasonStartsAt" },
  { label: "Registration closes", field: "registrationClosesAt" },
  { label: "Playoffs start", field: "playoffStartsAt" },
];

const startOfDayMs = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export const buildLadderPhaseDates = (
  ladder: PhaseDateLadder,
  now: Date = new Date(),
): LadderPhaseDate[] => {
  const pendingDates = isAwaitingFillUp(ladder)
    ? fillUpPendingDates(ladder)
    : {};
  return LADDER_PHASE_DATE_FIELDS.map(({ label, field }) => {
    const pending = pendingDates[field];
    if (pending) return { label, date: null, daysAway: null, pending };
    const value = ladder[field];
    const date = value && value.getTime() > 0 ? value : null;
    return {
      label,
      date,
      daysAway: date
        ? Math.round((startOfDayMs(date) - startOfDayMs(now)) / DAY_MS)
        : null,
    };
  });
};

export const describeDaysAway = (
  daysAway: number | null,
): string | undefined => {
  if (daysAway === null) return undefined;
  if (daysAway === 0) return "Today";
  if (daysAway === 1) return "Tomorrow";
  if (daysAway === -1) return "Yesterday";
  return daysAway > 0 ? `In ${daysAway} days` : `${-daysAway} days ago`;
};

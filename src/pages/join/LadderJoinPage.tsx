import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  getLadderEligibilityRule,
  getLadderEntrantNoun,
  getLadderEntrantsNeededToStart,
  getLadderEntrantsToStart,
  getLadderLocation,
  getLadderRegistrationBlock,
  isFillUpLadder,
} from "courtchamps-shared/helpers";
import type { LadderRegistrationBlock } from "courtchamps-shared/helpers";
import { LADDER_STATUS } from "courtchamps-shared/types";
import type { Ladder } from "courtchamps-shared/types";

import LadderJoinDetails, {
  LadderJoinSkeleton,
  LadderNotFound,
} from "./LadderJoinDetails";
import { fetchLadder } from "../../services/ladders";

const BLOCK_COPY: Record<
  LadderRegistrationBlock,
  { label: string; title: string }
> = {
  closed: { label: "registration closed", title: "Registration has closed" },
  not_open: { label: "coming soon", title: "Registration opens soon" },
  full: { label: "full", title: "This ladder is full" },
};

/** The page a shared ladder link opens, for free and paid ladders. */
const LadderJoinPage: React.FC = () => {
  const { ladderId } = useParams<{ ladderId: string }>();
  const [ladder, setLadder] = useState<Ladder | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ladderId) return;
    const load = async () => {
      try {
        setLadder(await fetchLadder({ ladderId }));
      } catch (error) {
        console.error(error);
        setFailed(true);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [ladderId]);

  if (loading) return <LadderJoinSkeleton />;

  if (!ladder) {
    return (
      <LadderNotFound
        text={
          failed
            ? "Failed to load this ladder. Please try again."
            : "This ladder link may have expired or been removed."
        }
      />
    );
  }

  if (ladder.status === LADDER_STATUS.CANCELLED) {
    return <LadderNotFound text="This ladder has been cancelled." />;
  }

  const block = getLadderRegistrationBlock(ladder, Date.now());
  const noun = getLadderEntrantNoun(ladder.ladderType);
  const joined = ladder.participantCount;
  const waitingToFill = isFillUpLadder(ladder) && !ladder.seasonStartedAt;
  const needed = waitingToFill
    ? getLadderEntrantsNeededToStart(joined, ladder)
    : 0;
  const joinedLabel = joined.toLocaleString("en-GB");

  return (
    <LadderJoinDetails
      ladder={ladder}
      label={`Ladder · ${block ? BLOCK_COPY[block].label : "now open"}`}
      location={getLadderLocation(ladder)}
      entrantsTag={
        waitingToFill
          ? `${joinedLabel} / ${getLadderEntrantsToStart(ladder).toLocaleString("en-GB")} joined`
          : joined > 0
            ? `${joinedLabel} joined`
            : undefined
      }
      firstEntrant={joined === 0}
      ctaTitle={block ? BLOCK_COPY[block].title : "Registration is open"}
      ctaText={
        block ? (
          <>
            Download Court Champs to see <strong>{ladder.name}</strong> and find
            other ladders.
          </>
        ) : (
          <>
            Download Court Champs and join <strong>{ladder.name}</strong> in the
            app.
            {needed > 0
              ? ` It starts as soon as ${needed.toLocaleString("en-GB")} more ${noun}${needed === 1 ? "" : "s"} join.`
              : ""}
          </>
        )
      }
      eligibilityRule={
        block === "closed" ? null : getLadderEligibilityRule(ladder)
      }
    />
  );
};

export default LadderJoinPage;

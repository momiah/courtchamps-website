import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { LADDER_PRE_REGISTRATION_STATUS } from "courtchamps-shared/types";
import type { LadderPreRegistration } from "courtchamps-shared/types";

import LadderJoinDetails, {
  LadderJoinSkeleton,
  LadderNotFound,
} from "./LadderJoinDetails";
import {
  countLadderPreRegistrants,
  fetchLadderPreRegistration,
} from "../../services/ladderPreRegistrations";

/** The page a shared pre-registration link opens: the prize, how it works and the store links. */
const LadderPreRegistrationJoinPage: React.FC = () => {
  const { preRegistrationId } = useParams<{ preRegistrationId: string }>();
  const [preRegistration, setPreRegistration] =
    useState<LadderPreRegistration | null>(null);
  const [registeredCount, setRegisteredCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!preRegistrationId) return;
    const load = async () => {
      try {
        const [found, count] = await Promise.all([
          fetchLadderPreRegistration(preRegistrationId),
          countLadderPreRegistrants(preRegistrationId).catch(() => 0),
        ]);
        setPreRegistration(found);
        setRegisteredCount(count);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [preRegistrationId]);

  if (loading) return <LadderJoinSkeleton />;

  if (
    !preRegistration ||
    preRegistration.status === LADDER_PRE_REGISTRATION_STATUS.CLOSED
  ) {
    return (
      <LadderNotFound text="This ladder isn't open for pre-registration." />
    );
  }

  const launched =
    preRegistration.status === LADDER_PRE_REGISTRATION_STATUS.LAUNCHED;

  return (
    <LadderJoinDetails
      ladder={preRegistration}
      label={launched ? "Ladder · now open" : "Ladder · coming soon"}
      location={preRegistration.region}
      entrantsTag={
        registeredCount > 0
          ? `${registeredCount.toLocaleString("en-GB")} pre-registered`
          : undefined
      }
      firstEntrant={registeredCount === 0}
      ctaTitle={launched ? "Registration is open" : "Be first in"}
      ctaText={
        launched ? (
          <>
            Download Court Champs and join{" "}
            <strong>{preRegistration.name}</strong> in the app.
          </>
        ) : (
          <>
            Download Court Champs, sign in and pre-register for{" "}
            <strong>{preRegistration.name}</strong>. Nothing to pay today.
          </>
        )
      }
    />
  );
};

export default LadderPreRegistrationJoinPage;

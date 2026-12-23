import React from "react";
import { Link } from "react-router-dom";
import styled from "styled-components";
import {
  formatCurrency,
  getLadderEntryPrice,
  getLadderPlayoffStructure,
  getLadderPrizePlaces,
  PAID_LADDER_AGE_DISCLAIMER,
  TERMS_PATH,
  getPlatformFeeFootnote,
} from "courtchamps-shared";
import {
  formatLadderPrizePool,
  getFullLadderPrizeTable,
  getLadderEntrantNoun,
  isCashLadder,
} from "courtchamps-shared/helpers";
import type { LadderPreRegistrationDetails } from "courtchamps-shared/types";
import { ccImageEndpoint } from "courtchamps-shared/schema";

import Tag from "../../components/Tag";
import LadderHowItWorks from "./LadderHowItWorks";
import { TERMS_ANCHORS } from "../legal/TermsPage";
import {
  CTACard,
  CTASubtitle,
  CTATitle,
  CompetitionLabel,
  CompetitionName,
  ErrorCard,
  ErrorIcon,
  ErrorText,
  ErrorTitle,
  FooterText,
  HeroCard,
  HeroContent,
  HeroImage,
  HeroOverlay,
  LocationText,
  PageContainer,
  SectionCard,
  SectionTitle,
  SkeletonBlock,
  SkeletonWrapper,
  StoreBadges,
  TagsRow,
} from "./joinParts";

interface LadderJoinDetailsProps {
  ladder: Pick<
    LadderPreRegistrationDetails,
    | "name"
    | "image"
    | "ladderType"
    | "entryFee"
    | "currencyType"
    | "payoutStructure"
    | "maxPlayers"
  >;
  label: string;
  location: string;
  entrantsTag?: string;
  firstEntrant: boolean;
  ctaTitle: string;
  ctaText: React.ReactNode;
  eligibilityRule?: string | null;
}

/** What a shared ladder or pre-registration link shows: the prize, how it works and the store links. */
const LadderJoinDetails: React.FC<LadderJoinDetailsProps> = ({
  ladder,
  label,
  location,
  entrantsTag,
  firstEntrant,
  ctaTitle,
  ctaText,
  eligibilityRule,
}) => {
  const cash = isCashLadder(ladder);
  const noun = getLadderEntrantNoun(ladder.ladderType);
  const { playoffSpots } = getLadderPlayoffStructure(ladder.maxPlayers);
  const prizePlaces = getLadderPrizePlaces(
    ladder.maxPlayers,
    cash,
    ladder.payoutStructure,
  );
  const { entryFee } = getLadderEntryPrice(ladder.entryFee);
  const money = (amount: number) =>
    formatCurrency(amount, ladder.currencyType);
  const places = ladder.maxPlayers.toLocaleString("en-GB");

  return (
    <PageContainer>
      <HeroCard>
        <HeroImage
          src={ladder.image || ccImageEndpoint}
          alt={ladder.name}
          isDefault={!ladder.image}
        />
        <HeroOverlay />
        <HeroContent>
          <CompetitionLabel>
            {label}
          </CompetitionLabel>
          <CompetitionName>{ladder.name}</CompetitionName>
          {location ? <LocationText>📍 {location}</LocationText> : null}
        </HeroContent>
      </HeroCard>

      <PrizeCard>
        <PrizeLabel>Prize pool up to</PrizeLabel>
        <PrizeAmount>{formatLadderPrizePool(ladder)}</PrizeAmount>
        <PrizeLabel>
          with a full ladder of {places} {noun}s
        </PrizeLabel>
      </PrizeCard>

      <TagsRow>
        <Tag name={ladder.ladderType} color="rgba(0,162,255,0.12)" />
        <Tag name={cash ? `${money(entryFee)}* entry` : "Free entry"} />
        <Tag name={`${places} places`} icon="person" iconColor="#00A2FF" />
        {entrantsTag ? <Tag name={entrantsTag} /> : null}
      </TagsRow>

      <SectionCard>
        <SectionTitle>Prize breakdown</SectionTitle>
        <PrizeTable>
          <thead>
            <tr>
              <th>Finish</th>
              {cash ? <th>Cash</th> : null}
              <th>CP</th>
            </tr>
          </thead>
          <tbody>
            {getFullLadderPrizeTable(ladder).map((row) => (
              <tr key={row.fromPlace}>
                <PlaceCell>{row.label}</PlaceCell>
                {cash ? (
                  <CashCell>{row.cash > 0 ? money(row.cash) : "–"}</CashCell>
                ) : null}
                <td>{row.cp.toLocaleString("en-GB")}</td>
              </tr>
            ))}
          </tbody>
        </PrizeTable>
        <Note>
          The prize pool grows with every {noun} who joins. Payouts shown are
          for a full ladder.
        </Note>
      </SectionCard>

      <LadderHowItWorks
        noun={noun}
        maxPlayers={ladder.maxPlayers}
        playoffSpots={playoffSpots}
        prizePlaces={prizePlaces}
        cash={cash}
        prizePool={formatLadderPrizePool(ladder)}
        firstEntrant={firstEntrant}
      />

      <CTACard>
        <CTATitle>{ctaTitle}</CTATitle>
        <CTASubtitle>{ctaText}</CTASubtitle>
        <StoreBadges />
      </CTACard>

      {cash ? (
        <Note style={{ maxWidth: 680, textAlign: "center" }}>
          {getPlatformFeeFootnote(ladder.entryFee, ladder.currencyType)}{" "}
          {PAID_LADDER_AGE_DISCLAIMER}
        </Note>
      ) : null}
      {eligibilityRule ? (
        <Note style={{ maxWidth: 680, textAlign: "center" }}>
          {eligibilityRule}
        </Note>
      ) : null}
      <Note style={{ maxWidth: 680, textAlign: "center" }}>
        Joining means you accept the{" "}
        <TermsLink to={`${TERMS_PATH}#${TERMS_ANCHORS.ladderTerms}`}>
          Ladder Terms
        </TermsLink>{" "}
        and{" "}
        <TermsLink to={`${TERMS_PATH}#${TERMS_ANCHORS.ladderRules}`}>
          Rules
        </TermsLink>
        .
      </Note>

      <FooterText>© {new Date().getFullYear()} Court Champs</FooterText>
    </PageContainer>
  );
};

export default LadderJoinDetails;

export const LadderJoinSkeleton: React.FC = () => (
  <PageContainer>
    <SkeletonWrapper>
      <SkeletonBlock height={220} borderRadius={16} />
      <SkeletonBlock height={48} width="50%" />
      <SkeletonBlock height={200} />
      <SkeletonBlock height={140} />
    </SkeletonWrapper>
  </PageContainer>
);

export const LadderNotFound: React.FC<{ text: string }> = ({ text }) => (
  <PageContainer>
    <ErrorCard>
      <ErrorIcon>🏸</ErrorIcon>
      <ErrorTitle>Ladder Not Found</ErrorTitle>
      <ErrorText>{text}</ErrorText>
      <Link
        to="/"
        style={{ color: "#00A2FF", marginTop: 16, display: "block" }}
      >
        ← Back to Court Champs
      </Link>
    </ErrorCard>
  </PageContainer>
);

const PrizeCard = styled.div({
  width: "100%",
  maxWidth: 680,
  textAlign: "center",
  border: "1.5px solid #ffc800",
  borderRadius: 14,
  padding: "18px 16px",
  marginBottom: 16,
  boxSizing: "border-box",
  backgroundColor: "rgba(255,200,0,0.06)",
});

const PrizeLabel = styled.div({
  fontSize: 14,
  color: "#c9d6e3",
});

const PrizeAmount = styled.div({
  fontSize: 44,
  fontWeight: 800,
  color: "#ffc800",
  lineHeight: 1.15,
  margin: "2px 0",
  "@media (max-width: 480px)": {
    fontSize: 36,
  },
});

const PrizeTable = styled.table({
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 14,
  "th, td": {
    textAlign: "left",
    padding: "10px 6px",
    borderTop: "1px solid rgba(255,255,255,0.08)",
  },
  th: {
    color: "#9fb8c8",
    fontWeight: 600,
    fontSize: 12,
    borderTop: "none",
  },
  td: { color: "#fff", fontWeight: 600 },
});

const PlaceCell = styled.td({ color: "#00A2FF !important" });

const CashCell = styled.td({ color: "#ffc800 !important" });

const TermsLink = styled(Link)({ color: "#00A2FF" });

const Note = styled.p({
  fontSize: 12,
  color: "#8a9bab",
  lineHeight: 1.5,
  margin: "10px 0 0",
});

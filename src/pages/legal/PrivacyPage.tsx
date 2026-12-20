import React from "react";
import { Link } from "react-router-dom";
import styled from "styled-components";
import {
  COURT_CHAMPS_CONTACT_EMAIL,
  PRIVACY_POLICY,
  PRIVACY_POLICY_INTRO,
  PRIVACY_POLICY_VERSION_LINE,
  TERMS_PATH,
} from "courtchamps-shared";

import LegalSections from "../../components/legal/LegalSections";
import { FooterText, PageContainer } from "../join/joinParts";

const PrivacyPage: React.FC = () => (
  <PageContainer>
    <Content>
      <PageTitle>Privacy Policy</PageTitle>
      <Version data-testid="privacy-version">{PRIVACY_POLICY_VERSION_LINE}</Version>
      <Intro>{PRIVACY_POLICY_INTRO}</Intro>
      <LegalSections sections={PRIVACY_POLICY} idPrefix="privacy" />
      <Intro>
        Questions about your data? Email{" "}
        <a href={`mailto:${COURT_CHAMPS_CONTACT_EMAIL}`}>
          {COURT_CHAMPS_CONTACT_EMAIL}
        </a>
        . See also our <Link to={TERMS_PATH}>Terms &amp; Conditions</Link>.
      </Intro>
    </Content>
    <FooterText>© {new Date().getFullYear()} Court Champs</FooterText>
  </PageContainer>
);

export default PrivacyPage;

const Content = styled.div({
  width: "100%",
  maxWidth: 760,
  paddingTop: 16,
  a: { color: "#00A2FF" },
});

const PageTitle = styled.h1({
  fontSize: 30,
  margin: "0 0 6px",
});

const Version = styled.div({
  fontSize: 13,
  color: "#93a7bd",
  marginBottom: 16,
});

const Intro = styled.p({
  fontSize: 14,
  color: "#9fb8c8",
  lineHeight: 1.6,
  margin: "0 0 14px",
});

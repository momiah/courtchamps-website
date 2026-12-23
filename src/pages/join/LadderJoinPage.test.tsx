import React from "react";
import { render, screen } from "@testing-library/react";
import type { Ladder } from "courtchamps-shared/types";
import LadderJoinPage from "./LadderJoinPage";

jest.mock(
  "react-router-dom",
  () => ({
    useParams: () => ({ ladderId: "ladder-1" }),
    Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  }),
  { virtual: true },
);
jest.mock("./joinParts", () => {
  const actual = jest.requireActual("./joinParts");
  return { ...actual, StoreBadges: () => null };
});
jest.mock("./LadderHowItWorks", () => () => null);
jest.mock("../legal/TermsPage", () => ({
  TERMS_ANCHORS: { ladderTerms: "terms", ladderRules: "rules" },
}));

const mockFetchLadder = jest.fn();
jest.mock("../../services/ladders", () => ({
  fetchLadder: (...args: unknown[]) => mockFetchLadder(...args),
}));

const DAY_MS = 24 * 60 * 60 * 1000;

const ladder = (overrides: Partial<Ladder> = {}) =>
  ({
    ladderId: "ladder-1",
    name: "Copenhagen Men's Singles",
    image: "",
    city: "Copenhagen",
    countryCode: "DK",
    region: "Copenhagen",
    ladderType: "Singles",
    genderType: "Mens",
    status: "registrationOpen",
    registrationOpensAt: new Date(Date.now() - DAY_MS),
    registrationClosesAt: new Date(Date.now() + 30 * DAY_MS),
    entryFee: 0,
    currencyType: "GBP",
    payoutStructure: "progressive",
    maxPlayers: 1024,
    participantCount: 100,
    ...overrides,
  }) as Ladder;

const renderLadder = (overrides?: Partial<Ladder>) => {
  mockFetchLadder.mockResolvedValue(ladder(overrides));
  return render(<LadderJoinPage />);
};

describe("LadderJoinPage", () => {
  beforeEach(() => mockFetchLadder.mockReset());

  it("shows a free fill-up ladder, its progress and who can join", async () => {
    renderLadder({ startAtEntrants: 512, eligibilityRadiusMiles: 25 });
    expect(
      await screen.findByRole("heading", { name: "Copenhagen Men's Singles" }),
    ).toBeInTheDocument();
    expect(mockFetchLadder).toHaveBeenCalledWith({ ladderId: "ladder-1" });
    expect(screen.getByText("📍 Copenhagen, DK")).toBeInTheDocument();
    expect(screen.getByText("FREE ENTRY")).toBeInTheDocument();
    expect(screen.getByText("100 / 512 JOINED")).toBeInTheDocument();
    expect(screen.getByText("Registration is open")).toBeInTheDocument();
    expect(screen.getByText(/412 more players join/)).toBeInTheDocument();
    expect(screen.getByText(/within 25 miles/)).toBeInTheDocument();
  });

  it("shows a paid ladder with its entry fee and cash prizes", async () => {
    renderLadder({ entryFee: 10 });
    expect(await screen.findByText("£10* ENTRY")).toBeInTheDocument();
    expect(screen.getByText("Cash")).toBeInTheDocument();
    expect(screen.queryByText(/of the ladder's courts/)).toBeNull();
  });

  it.each([
    ["closed", { status: "playoffs" }, "Registration has closed"],
    ["full", { participantCount: 1024 }, "This ladder is full"],
    [
      "not open yet",
      { registrationOpensAt: new Date(Date.now() + DAY_MS) },
      "Registration opens soon",
    ],
  ])("doesn't invite anyone to join a %s ladder", async (_, state, title) => {
    renderLadder(state as Partial<Ladder>);
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.queryByText("Registration is open")).toBeNull();
  });

  it("drops the who-can-join rule once registration has closed", async () => {
    renderLadder({ status: "playoffs" });
    await screen.findByText("Registration has closed");
    expect(screen.queryByText(/To join/)).toBeNull();
  });

  it("says when a ladder was cancelled or doesn't exist", async () => {
    const { unmount } = renderLadder({ status: "cancelled" });
    expect(
      await screen.findByText("This ladder has been cancelled."),
    ).toBeInTheDocument();
    unmount();
    mockFetchLadder.mockResolvedValue(null);
    render(<LadderJoinPage />);
    expect(await screen.findByText("Ladder Not Found")).toBeInTheDocument();
  });
});

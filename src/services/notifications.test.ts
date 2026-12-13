jest.mock("../firebase/config", () => ({ db: {} }));

const mockGetDoc = jest.fn();
const mockSetDoc = jest.fn();
const mockDeleteDoc = jest.fn();
jest.mock("firebase/firestore", () => ({
  collection: (_db: unknown, ...path: string[]) => ({ __col: path.join("/") }),
  deleteDoc: (...args: unknown[]) => mockDeleteDoc(...args),
  doc: (_db: unknown, ...path: string[]) => ({ __doc: path.join("/") }),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  getDocs: jest.fn(),
  setDoc: (...args: unknown[]) => mockSetDoc(...args),
}));

// eslint-disable-next-line import/first
import {
  buildNotification,
  resetNotificationOverride,
  saveNotificationOverride,
} from "./notifications";

const overrideDoc = (data: unknown) => ({
  exists: () => data !== null,
  data: () => data,
});

const courtApproved = (override?: unknown) =>
  buildNotification({
    key: "ladderCourt.approved",
    vars: { court: "Mile End", ladder: "London Singles" },
    recipientId: "player-1",
    senderId: "system",
    ...(override === undefined ? {} : { override: override as never }),
  });

beforeEach(() => jest.clearAllMocks());

describe("buildNotification", () => {
  it("uses the catalogue wording when no admin has edited it", async () => {
    mockGetDoc.mockResolvedValue(overrideDoc(null));
    await expect(courtApproved()).resolves.toMatchObject({
      recipientId: "player-1",
      senderId: "system",
      message:
        "Mile End has been approved. You can now select it in London Singles.",
    });
  });

  it("uses an admin's edit", async () => {
    mockGetDoc.mockResolvedValue(
      overrideDoc({ title: "Court approved", message: "{court} is live" }),
    );
    await expect(courtApproved()).resolves.toMatchObject({
      title: "Court approved",
      message: "Mile End is live",
    });
  });

  it("sends nothing when an admin has switched it off", async () => {
    mockGetDoc.mockResolvedValue(overrideDoc({ enabled: false }));
    await expect(courtApproved()).resolves.toBeNull();
  });

  it("falls back to the default when the edit can't be read", async () => {
    mockGetDoc.mockRejectedValue(new Error("permission-denied"));
    await expect(courtApproved()).resolves.toMatchObject({
      message:
        "Mile End has been approved. You can now select it in London Singles.",
    });
  });

  it("previews a draft without reading Firestore", async () => {
    await expect(
      courtApproved({ message: "Draft {court}" }),
    ).resolves.toMatchObject({ message: "Draft Mile End" });
    expect(mockGetDoc).not.toHaveBeenCalled();
  });
});

describe("saving edits", () => {
  it("stores the edit with who made it", async () => {
    const saved = await saveNotificationOverride({
      key: "ladderCourt.approved",
      override: { message: "{court} is live" },
      updatedBy: "admin-1",
    });
    expect(mockSetDoc).toHaveBeenCalledWith(
      { __doc: "notificationTemplates/ladderCourt.approved" },
      saved,
    );
    expect(saved).toMatchObject({
      message: "{court} is live",
      updatedBy: "admin-1",
    });
  });

  it("removes the edit to go back to the default", async () => {
    await resetNotificationOverride("ladderCourt.approved");
    expect(mockDeleteDoc).toHaveBeenCalledWith({
      __doc: "notificationTemplates/ladderCourt.approved",
    });
  });
});

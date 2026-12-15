import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from "firebase/firestore";
import {
  NOTIFICATION_TEMPLATES_COLLECTION,
  renderNotification,
} from "courtchamps-shared";
import type {
  NotificationKey,
  NotificationTemplateOverride,
  NotificationVars,
} from "courtchamps-shared";
import { notificationSchema } from "courtchamps-shared/schema";
import type { Notification } from "courtchamps-shared/types";
import { getFunctions, httpsCallable } from "firebase/functions";

import firebaseApp, { db } from "../firebase/config";

const USERS_COLLECTION = "users";

export const fetchNotificationOverride = async (
  key: NotificationKey,
): Promise<NotificationTemplateOverride | null> => {
  try {
    const snap = await getDoc(doc(db, NOTIFICATION_TEMPLATES_COLLECTION, key));
    return snap.exists() ? (snap.data() as NotificationTemplateOverride) : null;
  } catch (error) {
    console.warn(`Notification override for ${key} unavailable:`, error);
    return null;
  }
};

export const fetchNotificationOverrides = async (): Promise<
  Record<string, NotificationTemplateOverride>
> => {
  const snapshot = await getDocs(
    collection(db, NOTIFICATION_TEMPLATES_COLLECTION),
  );
  return Object.fromEntries(
    snapshot.docs.map((entry) => [
      entry.id,
      entry.data() as NotificationTemplateOverride,
    ]),
  );
};

export const saveNotificationOverride = async ({
  key,
  override,
  updatedBy,
}: {
  key: NotificationKey;
  override: Pick<NotificationTemplateOverride, "title" | "message" | "enabled">;
  updatedBy: string;
}): Promise<NotificationTemplateOverride> => {
  const saved: NotificationTemplateOverride = {
    ...override,
    updatedAt: new Date(),
    updatedBy,
  };
  await setDoc(doc(db, NOTIFICATION_TEMPLATES_COLLECTION, key), saved);
  return saved;
};

export const resetNotificationOverride = async (
  key: NotificationKey,
): Promise<void> => {
  await deleteDoc(doc(db, NOTIFICATION_TEMPLATES_COLLECTION, key));
};

/**
 * A notification ready to write to a player's inbox, worded from the catalogue
 * with any admin edit applied. Null when an admin has switched it off.
 */
export const buildNotification = async <K extends NotificationKey>({
  key,
  vars,
  recipientId,
  senderId,
  type,
  data,
  override,
}: {
  key: K;
  vars: NotificationVars<K>;
  recipientId: string;
  senderId?: string;
  type?: string;
  data?: Notification["data"];
  override?: NotificationTemplateOverride | null;
}): Promise<Notification | null> => {
  const rendered = renderNotification(
    key,
    vars,
    override === undefined ? await fetchNotificationOverride(key) : override,
  );
  if (!rendered) return null;
  return {
    ...notificationSchema,
    createdAt: new Date(),
    recipientId,
    ...(senderId ? { senderId } : {}),
    type: type ?? rendered.type,
    ...(rendered.title ? { title: rendered.title } : {}),
    message: rendered.message,
    ...(data ? { data } : {}),
  } as Notification;
};

export const fetchTestRecipient = async (
  uid: string,
): Promise<{ username: string | null; devices: number }> => {
  const snap = await getDoc(doc(db, USERS_COLLECTION, uid));
  const user = snap.exists() ? snap.data() : undefined;
  return {
    username: user?.username ?? null,
    devices: (user?.pushTokens ?? []).length,
  };
};

export interface TestSendResult {
  recipientId: string;
  username: string | null;
  devices: number;
}

/** Sends the draft wording, with example values, as a push and inbox notification to the signed-in admin. */
export const sendTestNotification = async ({
  key,
  override,
}: {
  key: NotificationKey;
  override: Pick<NotificationTemplateOverride, "title" | "message">;
}): Promise<TestSendResult> => {
  const send = httpsCallable<
    { key: NotificationKey; override: typeof override },
    TestSendResult
  >(getFunctions(firebaseApp), "sendTestNotification");
  return (await send({ key, override })).data;
};

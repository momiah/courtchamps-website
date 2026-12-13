import React, { useCallback, useEffect, useMemo, useState } from "react";
import styled from "styled-components";
import {
  NOTIFICATION_AREAS,
  NOTIFICATION_KEYS,
  findUnknownPlaceholders,
  getNotificationDefinition,
  renderNotification,
} from "courtchamps-shared";
import type {
  NotificationArea,
  NotificationKey,
  NotificationTemplateOverride,
  NotificationVars,
} from "courtchamps-shared";

import AdminLayout from "../../components/admin/AdminLayout";
import AdminTable from "../../components/admin/AdminTable";
import type { AdminTableColumn } from "../../components/admin/AdminTable";
import FilterTabs from "../../components/admin/FilterTabs";
import type { FilterTabItem } from "../../components/admin/FilterTabs";
import FormField from "../../components/admin/FormField";
import Modal from "../../components/admin/Modal";
import StatusPill from "../../components/admin/StatusPill";
import type { StatusTone } from "../../components/admin/StatusPill";
import {
  PrimaryButton,
  SecondaryButton,
  TextArea,
  TextInput,
} from "../../components/admin/formControls";
import { useAuth } from "../../context/AuthContext";
import {
  fetchNotificationOverrides,
  fetchTestRecipient,
  resetNotificationOverride,
  saveNotificationOverride,
  sendTestNotification,
} from "../../services/notifications";

type AreaTab = "all" | NotificationArea;
type Overrides = Record<string, NotificationTemplateOverride>;

interface NotificationRow {
  key: NotificationKey;
  area: NotificationArea;
  description: string;
  sentFrom: string;
  preview: string;
  status: { label: string; tone: StatusTone };
}

const exampleVars = (key: NotificationKey) =>
  getNotificationDefinition(key).example as NotificationVars<typeof key>;

const statusOf = (
  key: NotificationKey,
  override: NotificationTemplateOverride | undefined,
): NotificationRow["status"] => {
  if (getNotificationDefinition(key).editable === false) {
    return { label: "Typed each time", tone: "neutral" };
  }
  if (override?.enabled === false) return { label: "Off", tone: "danger" };
  if (override?.title || override?.message) {
    return { label: "Edited", tone: "info" };
  }
  return { label: "Default", tone: "positive" };
};

const toRow = (
  key: NotificationKey,
  override: NotificationTemplateOverride | undefined,
): NotificationRow => {
  const definition = getNotificationDefinition(key);
  const rendered = renderNotification(key, exampleVars(key), {
    ...override,
    enabled: true,
  });
  return {
    key,
    area: definition.area,
    description: definition.description,
    sentFrom: definition.sentFrom.join(", "),
    preview: rendered?.message ?? definition.message,
    status: statusOf(key, override),
  };
};

const COLUMNS: AdminTableColumn<NotificationRow>[] = [
  {
    key: "notification",
    header: "Notification",
    render: (row) => (
      <Stacked>
        <span>{row.description}</span>
        <KeyText>{row.key}</KeyText>
      </Stacked>
    ),
  },
  { key: "area", header: "Area", render: (row) => row.area },
  { key: "sentFrom", header: "Sent from", render: (row) => row.sentFrom },
  {
    key: "preview",
    header: "Wording (example)",
    render: (row) => <PreviewText>{row.preview}</PreviewText>,
  },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <StatusPill tone={row.status.tone}>{row.status.label}</StatusPill>
    ),
  },
];

function Notifications() {
  const [overrides, setOverrides] = useState<Overrides>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeArea, setActiveArea] = useState<AreaTab>("all");
  const [search, setSearch] = useState("");
  const [editingKey, setEditingKey] = useState<NotificationKey | null>(null);

  useEffect(() => {
    fetchNotificationOverrides()
      .then(setOverrides)
      .catch((error) => {
        console.error("Failed to load notification edits", error);
        setLoadError("Couldn't load the saved edits. Showing the defaults.");
      });
  }, []);

  const rows = useMemo(
    () => NOTIFICATION_KEYS.map((key) => toRow(key, overrides[key])),
    [overrides],
  );

  const tabs = useMemo<FilterTabItem<AreaTab>[]>(
    () => [
      { id: "all", label: "All", count: rows.length },
      ...Object.values(NOTIFICATION_AREAS).map((area) => ({
        id: area,
        label: area,
        count: rows.filter((row) => row.area === area).length,
      })),
    ],
    [rows],
  );

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (activeArea === "all" || row.area === activeArea) &&
        (!term ||
          [row.key, row.description, row.preview].some((text) =>
            text.toLowerCase().includes(term),
          )),
    );
  }, [rows, activeArea, search]);

  const handleSaved = useCallback(
    (key: NotificationKey, override: NotificationTemplateOverride | null) => {
      setOverrides((current) => {
        const next = { ...current };
        if (override) next[key] = override;
        else delete next[key];
        return next;
      });
      setEditingKey(null);
    },
    [],
  );

  return (
    <AdminLayout title="Notifications">
      <Intro>
        Every notification players receive, from the shared catalogue. Edit the
        wording or switch one off; the app, functions and website use your edit
        on their next send (within 10 minutes).
      </Intro>
      {loadError ? <ErrorText>{loadError}</ErrorText> : null}
      <Controls>
        <TextInput
          placeholder="Search notifications"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          data-testid="notifications-search"
        />
        <FilterTabs
          tabs={tabs}
          activeTabId={activeArea}
          onTabChange={(tabId) => setActiveArea(tabId as AreaTab)}
        />
      </Controls>
      <AdminTable
        columns={COLUMNS}
        rows={visibleRows}
        rowKey={(row) => row.key}
        onRowClick={(row) => setEditingKey(row.key)}
        emptyState="No notifications match your search."
        compact
      />
      {editingKey ? (
        <EditNotificationModal
          notificationKey={editingKey}
          override={overrides[editingKey]}
          onClose={() => setEditingKey(null)}
          onSaved={handleSaved}
        />
      ) : null}
    </AdminLayout>
  );
}

function EditNotificationModal({
  notificationKey: key,
  override,
  onClose,
  onSaved,
}: {
  notificationKey: NotificationKey;
  override: NotificationTemplateOverride | undefined;
  onClose: () => void;
  onSaved: (
    key: NotificationKey,
    override: NotificationTemplateOverride | null,
  ) => void;
}) {
  const { currentUser } = useAuth();
  const definition = getNotificationDefinition(key);
  const editable = definition.editable !== false;
  const [title, setTitle] = useState(override?.title ?? definition.title ?? "");
  const [message, setMessage] = useState(
    override?.message ?? definition.message,
  );
  const [enabled, setEnabled] = useState(override?.enabled !== false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [recipient, setRecipient] = useState<{
    username: string | null;
    devices: number;
  } | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    fetchTestRecipient(currentUser.uid)
      .then(setRecipient)
      .catch(() => setRecipient(null));
  }, [currentUser]);

  const recipientLabel = recipient?.username
    ? `@${recipient.username}`
    : (currentUser?.email ?? "your account");

  const unknownInTitle = findUnknownPlaceholders(key, title);
  const unknownInMessage = findUnknownPlaceholders(key, message);
  const messageBlank = message.trim().length === 0;
  const invalid =
    unknownInTitle.length > 0 || unknownInMessage.length > 0 || messageBlank;

  const draft = useMemo(
    () => ({
      ...(title.trim() && title !== (definition.title ?? "") ? { title } : {}),
      ...(message !== definition.message ? { message } : {}),
      ...(enabled ? {} : { enabled: false }),
    }),
    [title, message, enabled, definition.title, definition.message],
  );

  const preview = renderNotification(key, exampleVars(key), {
    ...draft,
    enabled: true,
  });

  const unknownError = (unknown: string[]) =>
    unknown.length > 0
      ? `Not a value this notification has: ${unknown
          .map((name) => `{${name}}`)
          .join(", ")}`
      : null;

  const save = async () => {
    if (!currentUser || invalid) return;
    setBusy(true);
    try {
      if (Object.keys(draft).length === 0) {
        if (override) await resetNotificationOverride(key);
        onSaved(key, null);
        return;
      }
      onSaved(
        key,
        await saveNotificationOverride({
          key,
          override: draft,
          updatedBy: currentUser.uid,
        }),
      );
    } catch (error) {
      console.error("Failed to save notification", error);
      setNotice("Couldn't save. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true);
    try {
      await resetNotificationOverride(key);
      onSaved(key, null);
    } catch (error) {
      console.error("Failed to reset notification", error);
      setNotice("Couldn't reset. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    if (!currentUser || invalid) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await sendTestNotification({
        key,
        override: {
          ...(draft.title ? { title: draft.title } : {}),
          ...(draft.message ? { message: draft.message } : {}),
        },
      });
      setNotice(
        result.devices > 0
          ? `Sent to ${recipientLabel}: a push to ${result.devices} device${
              result.devices === 1 ? "" : "s"
            } and the app's inbox.`
          : `Sent to ${recipientLabel}'s inbox in the app. That account has no devices registered for push, so no push was sent.`,
      );
    } catch (error) {
      console.error("Failed to send test notification", error);
      setNotice("Couldn't send the test. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const insertPlaceholder = (name: string) =>
    setMessage((current) => `${current}{${name}}`);

  return (
    <Modal title="Edit notification" onClose={onClose} width={640}>
      <Form>
        <Stacked>
          <strong>{definition.description}</strong>
          <KeyText>{key}</KeyText>
          <MetaText>
            {definition.area} · sent from {definition.sentFrom.join(", ")} ·{" "}
            {[
              definition.channels.push ? "push" : null,
              definition.channels.inbox ? "inbox" : null,
              definition.channels.email ? "email" : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </MetaText>
        </Stacked>

        {editable ? (
          <>
            <FormField
              label="Title"
              htmlFor="notification-title"
              hint="Shown as the push heading; without one the push says Court Champs."
              error={unknownError(unknownInTitle)}
            >
              <TextInput
                id="notification-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </FormField>
            <FormField
              label="Message"
              htmlFor="notification-message"
              error={
                messageBlank
                  ? "The message can't be empty."
                  : unknownError(unknownInMessage)
              }
            >
              <TextArea
                id="notification-message"
                rows={4}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </FormField>
            {definition.vars.length > 0 ? (
              <Placeholders>
                <MetaText>Values filled in when it's sent:</MetaText>
                {definition.vars.map((name) => (
                  <PlaceholderChip
                    key={name}
                    type="button"
                    onClick={() => insertPlaceholder(name)}
                    title={`Example: ${definition.example[name] ?? ""}`}
                  >
                    {`{${name}}`}
                  </PlaceholderChip>
                ))}
              </Placeholders>
            ) : null}
            <CheckboxRow>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
              />
              Send this notification
            </CheckboxRow>
          </>
        ) : (
          <MetaText>
            This notification is typed by an admin each time it is sent, so it
            has no wording to edit here.
          </MetaText>
        )}

        <PreviewCard>
          <MetaText>Preview with example values</MetaText>
          <PreviewTitle>{preview?.title ?? "Court Champs"}</PreviewTitle>
          <span>{preview?.message}</span>
          {!enabled ? (
            <ErrorText>Switched off: players won't get it.</ErrorText>
          ) : null}
        </PreviewCard>

        {editable ? (
          <MetaText data-testid="notification-test-recipient">
            Tests go to the account you're signed in with: {recipientLabel}
            {currentUser?.email && recipient?.username
              ? ` (${currentUser.email})`
              : ""}
            {recipient
              ? `, ${recipient.devices} device${recipient.devices === 1 ? "" : "s"} registered for push.`
              : "."}
          </MetaText>
        ) : null}
        {notice ? <MetaText>{notice}</MetaText> : null}

        {editable ? (
          <Buttons>
            <SecondaryButton
              type="button"
              onClick={sendTest}
              disabled={busy || invalid}
            >
              Send me a test
            </SecondaryButton>
            {override ? (
              <SecondaryButton type="button" onClick={reset} disabled={busy}>
                Reset to default
              </SecondaryButton>
            ) : null}
            <PrimaryButton
              type="button"
              onClick={save}
              disabled={busy || invalid}
            >
              Save
            </PrimaryButton>
          </Buttons>
        ) : null}
      </Form>
    </Modal>
  );
}

export default Notifications;

const Intro = styled.p({
  color: "#8fa3b8",
  fontSize: "0.9rem",
  margin: "0 0 16px",
  maxWidth: "720px",
});

const Controls = styled.div({
  display: "flex",
  flexDirection: "column",
  gap: "12px",
  marginBottom: "16px",
  maxWidth: "100%",
});

const Stacked = styled.div({
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  color: "#e4ecf3",
});

const KeyText = styled.code({
  color: "#8fa3b8",
  fontSize: "0.75rem",
});

const PreviewText = styled.span({
  display: "-webkit-box",
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  maxWidth: "420px",
  color: "#c7d4e1",
});

const MetaText = styled.span({
  color: "#8fa3b8",
  fontSize: "0.8rem",
});

const ErrorText = styled.span({
  color: "#ff7a7a",
  fontSize: "0.8rem",
});

const Form = styled.div({
  display: "flex",
  flexDirection: "column",
  gap: "16px",
});

const Placeholders = styled.div({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "8px",
});

const PlaceholderChip = styled.button({
  padding: "4px 10px",
  borderRadius: "999px",
  border: "1px solid rgba(0, 153, 240, 0.55)",
  backgroundColor: "rgba(0, 153, 240, 0.16)",
  color: "#4db8ff",
  fontSize: "0.8rem",
  fontFamily: "monospace",
  cursor: "pointer",
});

const CheckboxRow = styled.label({
  display: "flex",
  alignItems: "center",
  gap: "8px",
  color: "#e4ecf3",
  fontSize: "0.9rem",
  cursor: "pointer",
});

const PreviewCard = styled.div({
  display: "flex",
  flexDirection: "column",
  gap: "6px",
  padding: "14px 16px",
  borderRadius: "12px",
  backgroundColor: "#07111f",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  color: "#e4ecf3",
  fontSize: "0.9rem",
});

const PreviewTitle = styled.strong({
  color: "#FFFFFF",
});

const Buttons = styled.div({
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "flex-end",
  gap: "8px",
});

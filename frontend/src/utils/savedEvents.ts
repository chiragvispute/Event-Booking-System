import { useCallback, useSyncExternalStore } from "react";

const savedEventsChangedEvent = "stagepass:saved-events-changed";

function getStorageKey(userId: string | null): string {
  return `stagepass:saved-events:${userId ?? "guest"}`;
}

export function getSavedEventIds(userId: string | null): string[] {
  const saved = localStorage.getItem(getStorageKey(userId));
  if (!saved) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(saved);
    return Array.isArray(parsed) &&
      parsed.every((eventId) => typeof eventId === "string")
      ? parsed
      : [];
  } catch {
    return [];
  }
}

export function toggleSavedEvent(
  userId: string | null,
  eventId: string
): boolean {
  const savedEventIds = new Set(getSavedEventIds(userId));
  const isSaved = !savedEventIds.has(eventId);
  if (isSaved) {
    savedEventIds.add(eventId);
  } else {
    savedEventIds.delete(eventId);
  }

  localStorage.setItem(
    getStorageKey(userId),
    JSON.stringify([...savedEventIds])
  );
  window.dispatchEvent(
    new CustomEvent(savedEventsChangedEvent, { detail: { userId } })
  );
  return isSaved;
}

export function subscribeToSavedEvents(
  userId: string | null,
  onChange: () => void
): () => void {
  const handleChange = (event: Event) => {
    const changedUserId = (
      event as CustomEvent<{ userId: string | null }>
    ).detail?.userId;
    if (changedUserId === userId) {
      onChange();
    }
  };

  window.addEventListener(savedEventsChangedEvent, handleChange);
  return () => window.removeEventListener(savedEventsChangedEvent, handleChange);
}

export function useIsEventSaved(
  userId: string | null,
  eventId: string
): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => subscribeToSavedEvents(userId, onChange),
    [userId]
  );
  const getSnapshot = useCallback(
    () => getSavedEventIds(userId).includes(eventId),
    [eventId, userId]
  );

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

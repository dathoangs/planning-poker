const USER_ID_KEY = "pp:user-id";
const NAME_KEY = "pp:name";

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `u-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

/**
 * Returns the per-tab user ID, creating one in sessionStorage on first use.
 * A new tab gets a new ID so two tabs can act as two participants.
 */
export function getOrCreateUserId(): string {
  try {
    const existing = sessionStorage.getItem(USER_ID_KEY);
    if (existing) return existing;

    const id = createId();
    sessionStorage.setItem(USER_ID_KEY, id);
    return id;
  } catch {
    return createId();
  }
}

/** Returns the last name entered on this device, or `null` if unavailable. */
export function getSavedName(): string | null {
  try {
    return localStorage.getItem(NAME_KEY);
  } catch {
    return null;
  }
}

/** Persists the name for prefilling later forms; silently ignores storage errors. */
export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Private mode or a full quota: prefilling is a convenience, not a requirement.
  }
}

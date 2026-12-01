export type DataDomain =
  | "farmers"
  | "equipment"
  | "services"
  | "jobs"
  | "invoices"
  | "payments"
  | "settings"
  | "expenses"
  | "drivers";

export type SyncScope = DataDomain[] | "all";

const listeners = new Map<(domain: DataDomain) => void, SyncScope>();

export function subscribeDataSync(
  scope: SyncScope,
  listener: (domain: DataDomain) => void,
): () => void {
  listeners.set(listener, scope);
  return () => {
    listeners.delete(listener);
  };
}

export function emitDataSync(domain: DataDomain): void {
  for (const [listener, scope] of listeners) {
    if (scope === "all" || scope.includes(domain)) {
      listener(domain);
    }
  }
}

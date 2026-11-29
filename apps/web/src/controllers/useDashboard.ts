import { useEffect, useState } from "react";
import type { Dashboard } from "@kisan/contracts";
import { dashboardClient } from "../services/dashboard";
import { subscribeDataSync } from "../services/sync";

export function useDashboard(query: Pick<Dashboard, "from" | "to" | "asOf">) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const { from, to, asOf } = query;

  useEffect(() => {
    return subscribeDataSync("all", () => setRevision((r) => r + 1));
  }, []);

  useEffect(() => {
    let active = true;
    if (!from || !to || from > to) {
      setData(null);
      setError(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    dashboardClient
      .summary({ from, to, asOf })
      .then((value) => {
        if (active) {
          setData(value);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [from, to, asOf, revision]);

  return { data, loading, error };
}

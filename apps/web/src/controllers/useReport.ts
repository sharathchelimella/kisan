import { useEffect, useState } from "react";
import type { Report, ReportQuery } from "@kisan/contracts";
import { reportClient } from "../services/reports";
import { subscribeDataSync } from "../services/sync";

export function useReport(query: ReportQuery, enabled = true) {
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify(query);

  useEffect(() => {
    return subscribeDataSync("all", () => setRevision((r) => r + 1));
  }, []);

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setError(false);
      setLoading(false);
      return;
    }
    const value = JSON.parse(key) as ReportQuery;
    if (!value.from || !value.to || value.from > value.to) {
      setData(null);
      setError(false);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    reportClient
      .get(value)
      .then((result) => {
        if (active) {
          setData(result);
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
  }, [key, revision, enabled]);

  return { data, loading, error };
}

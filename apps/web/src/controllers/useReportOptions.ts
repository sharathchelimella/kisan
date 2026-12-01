import { useEffect, useState } from "react";
import { farmersClient } from "../services/farmers";
import { catalogClient } from "../services/catalog";
import { subscribeDataSync } from "../services/sync";

export type ReportFarmerOption = { id: string; name: string; village: string };
export type ReportEquipmentOption = {
  id: string;
  name: string;
  kind: string;
  active: boolean;
};
export type ReportServiceOption = { id: string; name: string };

async function allItems<T>(
  first: { items: T[]; total: number },
  fetchPage: (page: number) => Promise<{ items: T[]; total: number }>,
) {
  const pageCount = Math.ceil(first.total / 100);
  if (pageCount <= 1) return first.items;
  const rest = await Promise.all(
    Array.from({ length: pageCount - 1 }, (_, index) => fetchPage(index + 2)),
  );
  return [first, ...rest].flatMap((page) => page.items);
}

export function useReportOptions() {
  const [farmers, setFarmers] = useState<ReportFarmerOption[]>([]);
  const [equipment, setEquipment] = useState<ReportEquipmentOption[]>([]);
  const [services, setServices] = useState<ReportServiceOption[]>([]);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    return subscribeDataSync(["farmers", "equipment", "services"], () =>
      setRevision((r) => r + 1),
    );
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      farmersClient.list({ page: 1, pageSize: 100, archived: "false" }),
      catalogClient.equipment({ page: 1, pageSize: 100, active: "all" }),
      catalogClient.services({ page: 1, pageSize: 100, active: "all" }),
    ])
      .then(async ([farmerPage, equipmentPage, servicePage]) => {
        const [farmerItems, equipmentItems, serviceItems] = await Promise.all([
          allItems(farmerPage, (page) =>
            farmersClient.list({ page, pageSize: 100, archived: "false" }),
          ),
          allItems(equipmentPage, (page) =>
            catalogClient.equipment({ page, pageSize: 100, active: "all" }),
          ),
          allItems(servicePage, (page) =>
            catalogClient.services({ page, pageSize: 100, active: "all" }),
          ),
        ]);
        if (active) {
          setFarmers(
            farmerItems.map(({ id, name, village }) => ({
              id,
              name,
              village,
            })),
          );
          setEquipment(
            equipmentItems.map(({ id, name, kind, active: eqActive }) => ({
              id,
              name,
              kind,
              active: eqActive,
            })),
          );
          setServices(serviceItems.map(({ id, name }) => ({ id, name })));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [revision]);

  const villages = [
    ...new Set(farmers.map((f) => f.village).filter(Boolean)),
  ].sort();

  return { farmers, equipment, services, villages };
}

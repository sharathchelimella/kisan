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

export function useReportOptions() {
  const [farmers, setFarmers] = useState<ReportFarmerOption[]>([]);
  const [equipment, setEquipment] = useState<ReportEquipmentOption[]>([]);
  const [services, setServices] = useState<ReportServiceOption[]>([]);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    return subscribeDataSync(
      ["farmers", "equipment", "services"],
      () => setRevision((r) => r + 1),
    );
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      farmersClient.list({ page: 1, pageSize: 100, archived: "false" }),
      catalogClient.equipment({ page: 1, pageSize: 100, active: "all" }),
      catalogClient.services({ page: 1, pageSize: 100, active: "all" }),
    ])
      .then(([farmerPage, equipmentPage, servicePage]) => {
        if (active) {
          setFarmers(
            farmerPage.items.map(({ id, name, village }) => ({
              id,
              name,
              village,
            })),
          );
          setEquipment(
            equipmentPage.items.map(({ id, name, kind, active: eqActive }) => ({
              id,
              name,
              kind,
              active: eqActive,
            })),
          );
          setServices(servicePage.items.map(({ id, name }) => ({ id, name })));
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

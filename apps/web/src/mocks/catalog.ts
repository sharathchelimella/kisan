import type { CatalogClient } from "../models/catalog";
import { demoDb } from "./demo-db";

export const demoCatalog: CatalogClient = {
  async analytics(from, to) {
    return demoDb.catalog.analytics(from, to);
  },
  async equipment(query) {
    return demoDb.catalog.equipmentList(query);
  },
  async services(query) {
    return demoDb.catalog.serviceList(query);
  },
  async saveEquipment(input, id) {
    return demoDb.catalog.saveEquipment(input, id);
  },
  async saveService(input, id) {
    return demoDb.catalog.saveService(input, id);
  },
  async getEquipment(id) {
    return demoDb.catalog.getEquipment(id);
  },
};

import { Router, type RequestHandler } from "express";
import { buildRegister } from "../services/privacy.service.js";
import type { SettingsService } from "../services/settings.service.js";
import { csvCell } from "../services/terminalHistory.service.js";

/** API v1.10 §6 terdecies — registre des traitements (admin), JSON et CSV protégé contre les formules. */
export function privacyRouter(deps: { settings: SettingsService; requireAdmin: RequestHandler; now?: () => Date }): Router {
  const { settings, requireAdmin } = deps;
  const now = deps.now ?? (() => new Date());
  const router = Router();
  router.use(requireAdmin);

  router.get("/register", (_req, res) => {
    res.set("Cache-Control", "no-store").json(buildRegister(settings.get(), now()));
  });

  router.get("/register.csv", (_req, res) => {
    const reg = buildRegister(settings.get(), now());
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="registre-traitements.csv"',
      "Cache-Control": "no-store",
    });
    const lines = ["﻿id,purpose,legalBasis,dataCategories,dataSubjects,retention,recipients,transfersOutsideEU,security"];
    for (const a of reg.activities) {
      lines.push(
        [a.id, a.purpose, a.legalBasis, a.dataCategories.join(" ; "), a.dataSubjects, a.retention, a.recipients, a.transfersOutsideEU, a.security.join(" ; ")]
          .map(csvCell)
          .join(","),
      );
    }
    res.send(`${lines.join("\r\n")}\r\n`);
  });

  return router;
}

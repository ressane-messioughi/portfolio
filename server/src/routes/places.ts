import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import {
  createPlaceBody,
  idOrderBody,
  placeListQuery,
  updatePlaceBody,
  type CreatePlaceInput,
  type IdOrderBody,
  type PlaceListQuery,
  type UpdatePlaceInput,
} from "../schemas/places.js";
import type { PlaceService } from "../services/places.service.js";

/** API v1.11 §6 quattuordecies — repères de Plans. */
export function placesRouter(deps: { places: PlaceService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { places, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/", optionalAuth, validate({ query: placeListQuery }), (req, res) => {
    const { status } = req.validatedQuery as PlaceListQuery;
    const admin = Boolean(req.admin);
    res.json({ items: places.list({ admin, includeUnpublished: admin && status === "all" }) });
  });

  router.post("/", requireAdmin, validate({ body: createPlaceBody }), (req, res) => {
    res.status(201).json(places.create(req.body as CreatePlaceInput));
  });

  // Déclarée avant `/:id`.
  router.put("/order", requireAdmin, validate({ body: idOrderBody }), (req, res) => {
    res.json({ items: places.reorder((req.body as IdOrderBody).ids) });
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updatePlaceBody }), (req, res) => {
    res.json(places.update((req.validatedParams as IdParams).id, req.body as UpdatePlaceInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    places.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

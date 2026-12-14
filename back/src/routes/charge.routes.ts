import { Router } from "express";
import { controllerWrapper } from "../utils/ControllerWrapper.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import * as ChargeController from "../controllers/charge.controller.js";

// Gestion des charges de la plateforme : réservée à l'administration.
const router = Router();
router.use(authenticate);

// Routes fixes avant « /:id » pour que « resume » et « categories » ne soient pas lus comme des identifiants.
router.get("/resume", controllerWrapper(ChargeController.getResume));

router.get("/categories", controllerWrapper(ChargeController.getCategories));
router.post("/categories", controllerWrapper(ChargeController.creerCategorie));
router.put("/categories/:id", controllerWrapper(ChargeController.modifierCategorie));
router.delete("/categories/:id", controllerWrapper(ChargeController.supprimerCategorie));

router.get("/", controllerWrapper(ChargeController.getCharges));
router.post("/", controllerWrapper(ChargeController.creerCharge));
router.get("/:id", controllerWrapper(ChargeController.getCharge));
router.put("/:id", controllerWrapper(ChargeController.modifierCharge));
router.post("/:id/resilier", controllerWrapper(ChargeController.resilierCharge));

export default router;

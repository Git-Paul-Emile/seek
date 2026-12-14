import { Router } from "express";
import { controllerWrapper } from "../utils/ControllerWrapper.js";
import { authenticateOwner } from "../middlewares/ownerAuth.middleware.js";
import * as SalleController from "../controllers/salle.controller.js";

// Espaces événementiels : fiche publique de la salle et gestion par le propriétaire (tarifs, disponibilité).
const router = Router();

// Propriétaire (avant la route publique pour que « proprietaire » ne soit pas lu comme un identifiant)
router.get("/proprietaire/:bienId", authenticateOwner, controllerWrapper(SalleController.getGestionSalle));
router.put("/proprietaire/:bienId/tarifs", authenticateOwner, controllerWrapper(SalleController.enregistrerTarifs));
router.put("/proprietaire/:bienId/disponibilite", authenticateOwner, controllerWrapper(SalleController.enregistrerDisponibilite));

// Public
router.get("/:bienId", controllerWrapper(SalleController.getSallePublique));

export default router;

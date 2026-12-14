import { Router } from "express";
import { controllerWrapper } from "../utils/ControllerWrapper.js";
import { limiteurStrict } from "../middlewares/rateLimiter.middleware.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authenticateOwner } from "../middlewares/ownerAuth.middleware.js";
import * as AbonnementController from "../controllers/abonnement.controller.js";

// Abonnements propriétaires : plans publics, situation et achat du propriétaire, gestion admin.
const router = Router();

router.get("/plans", controllerWrapper(AbonnementController.getPlans));

router.get("/moi", authenticateOwner, controllerWrapper(AbonnementController.getMonAbonnement));
router.post("/plans/:id/payer", authenticateOwner, limiteurStrict, controllerWrapper(AbonnementController.payerPlan));

router.get("/admin/plans", authenticate, controllerWrapper(AbonnementController.adminGetPlans));
router.post("/admin/plans", authenticate, controllerWrapper(AbonnementController.adminCreerPlan));
router.put("/admin/plans/:id", authenticate, controllerWrapper(AbonnementController.adminModifierPlan));
router.delete("/admin/plans/:id", authenticate, controllerWrapper(AbonnementController.adminSupprimerPlan));
router.get("/admin/abonnements", authenticate, controllerWrapper(AbonnementController.adminGetAbonnements));

export default router;

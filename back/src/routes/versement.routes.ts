import { Router } from "express";
import { controllerWrapper } from "../utils/ControllerWrapper.js";
import { limiteurStrict } from "../middlewares/rateLimiter.middleware.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authenticateOwner } from "../middlewares/ownerAuth.middleware.js";
import * as VersementController from "../controllers/versement.controller.js";

// Versement des loyers aux propriétaires : numéro de réception (vérifié par SMS), historique, suivi admin.
const router = Router();

// Propriétaire
router.get("/reseaux", authenticateOwner, controllerWrapper(VersementController.getReseaux));
router.get("/compte", authenticateOwner, controllerWrapper(VersementController.getMonCompte));
router.post("/compte/code", authenticateOwner, limiteurStrict, controllerWrapper(VersementController.demanderCode));
router.post("/compte/confirmer", authenticateOwner, limiteurStrict, controllerWrapper(VersementController.confirmerCode));
router.get("/moi", authenticateOwner, controllerWrapper(VersementController.getMesVersements));

// Administration
router.get("/admin", authenticate, controllerWrapper(VersementController.adminGetVersements));
router.get("/admin/resume", authenticate, controllerWrapper(VersementController.adminGetResume));
router.post("/admin/:id/relancer", authenticate, controllerWrapper(VersementController.adminRelancer));

export default router;

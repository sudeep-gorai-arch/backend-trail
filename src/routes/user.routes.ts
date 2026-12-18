import { Router } from "express";
import { z } from "zod";
import { validate } from "../middlewares/validate.middleware";

import { authenticate } from "../middlewares/auth.middleware";

import { asyncHandler } from "../utils/asyncHandler";

import { userController } from "../controllers/user.controller";

const router = Router();

router.use(authenticate);

// ==============================
// ME
// GET /api/users/me
// ==============================

router.get(
  "/me",
  asyncHandler(userController.me)
);

// ==============================
// UPDATE PROFILE
// PUT /api/users/me
// ==============================

router.put(
  "/me",
  validate({ body: z.object({
    username: z.string().trim().min(1).max(80).optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    avatarUrl: z.string().url().max(2048).refine(url => url.startsWith('https://')).nullable().optional(),
  }).strict() }),
  asyncHandler(userController.updateProfile)
);

// ==============================
// DELETE ACCOUNT AND DATA
// DELETE /api/users/me
// ==============================

router.delete(
  "/me",
  asyncHandler(userController.deleteAccount)
);

export default router;
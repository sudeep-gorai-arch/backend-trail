import { Router } from 'express';
import prisma from '../config/prisma';
import { adminOnly } from '../middlewares/admin.middleware';
import { sessionTokenHash } from '../utils/sessionToken';
import { issueUploadGrant } from '../utils/uploadGrant';
import { rateLimit } from '../middlewares/rateLimit.middleware';
import { z } from 'zod';

import { authController } from '../controllers/auth.controller';

import { validate } from '../middlewares/validate.middleware';
import { authenticate } from '../middlewares/auth.middleware';

import { asyncHandler } from '../utils/asyncHandler';


const router = Router();

const loginSchema = z.object({

  email: z.string().email(),

  password: z
    .string()
    .min(1).max(256),

});


// POST /api/auth/login

router.post(

  '/login',
  rateLimit('login', { windowMs: 15 * 60_000, max: 30 }),

  validate({
    body: loginSchema
  }),

  asyncHandler(
    authController.login
  )

);





// POST /api/auth/logout
// Requires Authorization: Bearer token

router.post(

  '/logout',

  authenticate,

  asyncHandler(
    authController.logout
  )

);

//Google Login
router.post(
  "/google",
  rateLimit('google-login', { windowMs: 15 * 60_000, max: 60 }),
  validate({ body: z.object({ idToken: z.string().min(1).max(10000) }) }),
  asyncHandler(authController.google),
);



router.post('/upload-grant', rateLimit('upload-grant', { windowMs: 60_000, max: 30 }), authenticate, adminOnly,
  validate({ body: z.object({ method: z.enum(['POST', 'PUT', 'PATCH']), path: z.string().max(160) }) }),
  asyncHandler(async (req, res) => {
    const token = req.get('authorization')!.slice('Bearer '.length);
    const hash = sessionTokenHash(token);
    // Upgrade a live legacy session to a hashed record before issuing a scoped grant.
    await prisma.userSession.updateMany({ where: { token, userId: req.user!.id, isActive: true }, data: { token: hash } });
    const grant = issueUploadGrant(hash, req.body.method, req.body.path);
    res.set('Cache-Control', 'no-store').json({ success: true, data: { grant } });
  }));
export default router;
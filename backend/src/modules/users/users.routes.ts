import { Router } from 'express';
import { ADMIN_ROLE } from '../../constants/roles';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import * as controller from './users.controller';
import {
	adminUserListSchema,
	changePasswordSchema,
	changeUserRoleSchema,
	createAdminUserSchema,
	lockUserSchema,
	updateMeSchema,
	userIdParamsSchema,
} from './users.validation';

const router = Router();
const requireAdmin = [requireAuth, requireRole(ADMIN_ROLE)];

router.patch('/users/me', requireAuth, validate({ body: updateMeSchema }), controller.updateMe);
router.post('/users/me/change-password', requireAuth, validate({ body: changePasswordSchema }), controller.changePassword);

router.get('/admin/users', ...requireAdmin, validate({ query: adminUserListSchema }), controller.listAdminUsers);
router.post('/admin/users', ...requireAdmin, validate({ body: createAdminUserSchema }), controller.createAdminUser);
router.patch(
	'/admin/users/:id/role',
	...requireAdmin,
	validate({ params: userIdParamsSchema, body: changeUserRoleSchema }),
	controller.changeUserRole,
);
router.post(
	'/admin/users/:id/lock',
	...requireAdmin,
	validate({ params: userIdParamsSchema, body: lockUserSchema }),
	controller.lockUser,
);
router.post(
	'/admin/users/:id/unlock',
	...requireAdmin,
	validate({ params: userIdParamsSchema }),
	controller.unlockUser,
);

export default router;

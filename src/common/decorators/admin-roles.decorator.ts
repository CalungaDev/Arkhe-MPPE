import { SetMetadata } from '@nestjs/common';

export const ADMIN_ROLES_KEY = 'admin_roles';

export function AdminRoles(...roles: string[]) {
  return SetMetadata(ADMIN_ROLES_KEY, roles);
}

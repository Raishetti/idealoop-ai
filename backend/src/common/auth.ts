import { CanActivate, ExecutionContext, HttpStatus, Injectable, SetMetadata, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AppException, Errors } from './errors';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  departmentId: string;
  roles: string[];
  permissions: string[];
}

export const IS_PUBLIC = 'isPublic';
export const PERMISSIONS = 'permissions';

/** Marks a route as reachable without a token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** All listed permissions are required (resource-level checks happen in services). */
export const RequirePermissions = (...perms: string[]) => SetMetadata(PERMISSIONS, perms);
export const ANY_PERMISSIONS = 'anyPermissions';
/** Route is allowed when the user holds at least one of the permissions (e.g. full admin or read-only technical view). */
export const RequireAnyPermission = (...perms: string[]) => SetMetadata(ANY_PERMISSIONS, perms);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

export const hasPermission = (user: AuthUser, perm: string) => user.permissions.includes(perm);

/** Global guard: verifies the bearer token unless the route is @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw Errors.unauthenticated();
    try {
      const payload = this.jwt.verify(header.slice(7));
      req.user = {
        id: payload.sub,
        email: payload.email,
        fullName: payload.name,
        departmentId: payload.dept,
        roles: payload.roles ?? [],
        permissions: payload.perms ?? [],
      } satisfies AuthUser;
      return true;
    } catch (e) {
      if ((e as Error).name === 'TokenExpiredError') {
        throw new AppException('AUTH_TOKEN_EXPIRED', 'Your session expired. Sign in again.', HttpStatus.UNAUTHORIZED);
      }
      throw Errors.unauthenticated();
    }
  }
}

/** Global guard: enforces @RequirePermissions on every route. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS, [ctx.getHandler(), ctx.getClass()]);
    const any = this.reflector.getAllAndOverride<string[]>(ANY_PERMISSIONS, [ctx.getHandler(), ctx.getClass()]);
    if (!required?.length && !any?.length) return true;
    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user;
    if (!user) throw Errors.unauthenticated();
    if (required?.length && !required.every((p) => user.permissions.includes(p))) throw Errors.forbidden();
    if (any?.length && !any.some((p) => user.permissions.includes(p))) throw Errors.forbidden();
    return true;
  }
}

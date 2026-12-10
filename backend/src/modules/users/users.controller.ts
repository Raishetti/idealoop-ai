import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/auth';
import {
  CreateUserDto, DepartmentDto, SetPermissionsDto, SetRolesDto, SetStatusDto, UpdateDepartmentDto, UpdateUserDto, UserListQueryDto,
} from './users.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('users')
  @RequirePermissions('admin:users')
  list(@Query() q: UserListQueryDto) {
    return this.users.list(q);
  }

  @Get('users/lookup')
  lookup(@Query('q') q: string, @Query('role') role?: string) {
    return this.users.lookup(String(q ?? '').slice(0, 80), role && /^[A-Z_]{3,30}$/.test(role) ? role : undefined);
  }

  @Get('users/:id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.users.get(id, user);
  }

  @Post('users')
  @RequirePermissions('admin:users')
  create(@Body() dto: CreateUserDto, @CurrentUser() user: AuthUser) {
    return this.users.create(dto, user);
  }

  @Patch('users/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto, @CurrentUser() user: AuthUser) {
    return this.users.update(id, dto, user);
  }

  @Put('users/:id/roles')
  @RequirePermissions('admin:roles')
  setRoles(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetRolesDto, @CurrentUser() user: AuthUser) {
    return this.users.setRoles(id, dto.roles, user);
  }

  @Patch('users/:id/status')
  @RequirePermissions('admin:users')
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetStatusDto, @CurrentUser() user: AuthUser) {
    return this.users.setStatus(id, dto.isActive, user);
  }

  @Get('roles')
  @RequirePermissions('admin:roles')
  roles() {
    return this.users.roles();
  }

  @Get('permissions')
  @RequirePermissions('admin:roles')
  permissions() {
    return this.users.permissions();
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('admin:roles')
  setPermissions(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPermissionsDto, @CurrentUser() user: AuthUser) {
    return this.users.setRolePermissions(id, dto.permissions, user);
  }

  @Get('departments')
  departments(@Query('includeInactive') includeInactive?: string) {
    return this.users.departments(includeInactive === 'true');
  }

  @Post('departments')
  @RequirePermissions('admin:departments')
  createDepartment(@Body() dto: DepartmentDto, @CurrentUser() user: AuthUser) {
    return this.users.createDepartment(dto, user);
  }

  @Patch('departments/:id')
  @RequirePermissions('admin:departments')
  updateDepartment(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDepartmentDto, @CurrentUser() user: AuthUser) {
    return this.users.updateDepartment(id, dto, user);
  }
}

import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { NotificationsService } from './notifications.service';
import { SettingsService } from './settings.service';

@Global()
@Module({
  providers: [SettingsService, AuditService, NotificationsService],
  exports: [SettingsService, AuditService, NotificationsService],
})
export class CoreModule {}

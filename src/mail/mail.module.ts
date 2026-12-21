import { Global, Module } from '@nestjs/common';
import { EmailVerificationService } from './email-verification.service';
import { MailController } from './mail.controller';
import { MailService } from './mail.service';

/** Global, so signing up, ordering and newsletters can all send email without importing this module. */
@Global()
@Module({ controllers: [MailController], providers: [MailService, EmailVerificationService], exports: [MailService, EmailVerificationService] })
export class MailModule {}

import { Global, Module } from '@nestjs/common';
import { RevokedSessions } from './revoked-sessions';

/**
 * Pieces every part of the app shares. Global, because the sign-out list has to be the same one
 * everywhere: the guard reads it and the login services write to it.
 */
@Global()
@Module({ providers: [RevokedSessions], exports: [RevokedSessions] })
export class CommonModule {}

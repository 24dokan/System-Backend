import { IsString, MaxLength, MinLength } from 'class-validator';

export class SuspendDto {
  /** Shown to the seller, so they know what to change. */
  @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

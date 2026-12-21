import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateMemberDto {
  @IsEmail() email: string;
  @IsString() @MinLength(2) @MaxLength(100) name: string;
  @IsString() @MinLength(10) @MaxLength(100) password: string;
  /** What this login may do (see seller-permissions.ts). Unknown names are dropped. */
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) permissions?: string[];
}

export class UpdateMemberDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) permissions?: string[];
}

export class MemberPasswordDto {
  @IsString() @MinLength(10) @MaxLength(100) password: string;
}

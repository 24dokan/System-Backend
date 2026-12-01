import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateMemberDto {
  @IsEmail() email: string;
  @IsString() @MinLength(2) @MaxLength(100) name: string;
  @IsString() @MinLength(10) @MaxLength(100) password: string;
}

export class UpdateMemberDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class MemberPasswordDto {
  @IsString() @MinLength(10) @MaxLength(100) password: string;
}

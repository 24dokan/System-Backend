import { Type } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { UpdateProfileDto } from '../../sellers/dto/profile.dto';
import { IsStrongPassword } from '../../common/validators';

export class RegisterSellerDto {
  @IsString() @MinLength(2) @MaxLength(100) brandName: string;
  @IsEmail() email: string;
  @IsStrongPassword() password: string;
  /**
   * The person signing up. Optional, so an account can still be made with the three fields above,
   * but the public sign-up form asks for these and they save the seller filling them in later.
   */
  @IsOptional() @IsString() @MaxLength(60) contactFirstName?: string;
  @IsOptional() @IsString() @MaxLength(60) contactLastName?: string;
  @IsOptional() @IsString() @MaxLength(40) contactPhone?: string;
  /**
   * Everything else the four-step sign-up form asks: company, bank, store and e-invoicing details.
   * Every field is optional, so a seller who skips a step can still finish it later on the profile page.
   */
  @IsOptional() @ValidateNested() @Type(() => UpdateProfileDto) profile?: UpdateProfileDto;
}

export class LoginDto {
  @IsEmail() email: string;
  @IsString() @MaxLength(200) password: string;
  /** The six digit code from the authenticator app, when the account has two-step login switched on. */
  @IsOptional() @IsString() @Length(6, 6) code?: string;
  /** A printed recovery code, for a lost phone. Used instead of `code`. */
  @IsOptional() @IsString() @MaxLength(20) recoveryCode?: string;
}

export class RefreshDto {
  /** Left out by the browser, which sends the token in a cookie the page cannot read. Other clients may still send it here. */
  @IsOptional() @IsString() @MaxLength(4000) refreshToken?: string;
}

export class ChangeOwnPasswordDto {
  @IsString() @MaxLength(200) current: string;
  @IsStrongPassword('__none__') password: string;
}

export class StartTwoFactorDto {
  /** The current password, so a borrowed screen cannot switch two-step login on or off. */
  @IsString() @MaxLength(200) password: string;
}

export class ConfirmTwoFactorDto {
  @IsString() @Length(6, 6) code: string;
}

export class StopTwoFactorDto {
  @IsString() @MaxLength(200) password: string;
  @IsString() @Length(6, 6) code: string;
}

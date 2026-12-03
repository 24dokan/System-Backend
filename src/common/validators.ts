/**
 * Validation decorators used by the DTOs, so the rules live in one place and every screen
 * gets the same answer.
 */
import { ValidationArguments, ValidationOptions, registerDecorator } from 'class-validator';
import { MIN_PASSWORD_LENGTH, passwordProblem } from './password.rules';
import { SAFE_LINK_MESSAGE, isSafeLink } from './safe-url';

/**
 * A link a shopper may end up clicking. Only a page on this website or a full http(s) address.
 * Refuses "javascript:" and friends, which would otherwise run code in the shopper's browser.
 */
export function IsSafeLink(maxLength = 300, options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isSafeLink',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) => isSafeLink(value, maxLength),
        defaultMessage: () => SAFE_LINK_MESSAGE,
      },
    });
}

/**
 * A password long enough and not one of the ones that get guessed first.
 * `emailProperty` names the field holding the email address, so the password cannot simply be that.
 */
export function IsStrongPassword(emailProperty = 'email', options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isStrongPassword',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown, args?: ValidationArguments) => {
          const email = (args?.object as Record<string, unknown> | undefined)?.[emailProperty];
          return passwordProblem(value as string, typeof email === 'string' ? email : undefined) === null;
        },
        defaultMessage: (args?: ValidationArguments) => {
          const email = (args?.object as Record<string, unknown> | undefined)?.[emailProperty];
          return (
            passwordProblem(args?.value as string, typeof email === 'string' ? email : undefined) ??
            `Use at least ${MIN_PASSWORD_LENGTH} characters.`
          );
        },
      },
    });
}

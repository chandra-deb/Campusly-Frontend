/**
 * Phone number helpers for the student profile / registration forms.
 *
 * Backend contract (see the Phone Number API guide):
 *   - A stored phone number is exactly 14 characters: "+" followed by 13 digits.
 *   - The backend normalizes what you send, but only if the digit count works out.
 *   - A bare 11-digit local number gets the server's default country code added.
 *
 * The UI shows a fixed "+86" prefix and collects the 11-digit local part, so the
 * client always sends a full international number. Keep PHONE_COUNTRY_CODE in
 * sync with the server's SMS_DEFAULT_COUNTRY_CODE.
 */

/** Digits only, no "+". Must match the server's SMS_DEFAULT_COUNTRY_CODE. */
export const PHONE_COUNTRY_CODE = '86';

/** What the input renders in front of the field. */
export const PHONE_COUNTRY_CODE_LABEL = `+${PHONE_COUNTRY_CODE}`;

/** Digits in a bare local mobile number (e.g. 15301593392). */
export const LOCAL_PHONE_DIGITS = 11;

/** Digits in a full international number, country code included. */
export const INTERNATIONAL_PHONE_DIGITS = 13;

export const PHONE_EXAMPLE = '+8615301593392';

export const PHONE_FORMAT_HINT = `Enter the ${LOCAL_PHONE_DIGITS}-digit number, e.g. 15301593392.`;

export const PHONE_INVALID_MESSAGE = `Enter a phone number with country code, e.g. ${PHONE_EXAMPLE}.`;

export interface PhoneParseResult {
    /** 11-digit local part, or '' when the input could not be understood. */
    localDigits: string;
    /** True when the input parsed into a usable local number. */
    ok: boolean;
    /** Human-readable reason when ok is false. */
    message: string;
}

/** Drops spaces, dashes, dots, parentheses and any other non-digit noise. */
export function stripPhoneSeparators(raw: string | null | undefined): string {
    return (raw ?? '').replace(/\D/g, '');
}

/**
 * Turns anything the user might type or paste into the 11-digit local part.
 *
 * Accepts: 15301593392, 8615301593392, +8615301593392, +86 153 0159 3392.
 * Rejects: 0086-prefixed numbers (the backend does not strip "00"), and any
 * digit count that is neither 11 nor 13.
 */
export function parsePhoneInput(raw: string | null | undefined): PhoneParseResult {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) {
        return { localDigits: '', ok: false, message: 'Enter a phone number.' };
    }

    const digits = stripPhoneSeparators(trimmed);

    if (!digits) {
        return { localDigits: '', ok: false, message: PHONE_INVALID_MESSAGE };
    }

    // "00" international prefix is not stripped by the backend, so it would
    // arrive as a 15-digit number and be rejected there. Catch it here.
    if (/^00/.test(digits)) {
        return {
            localDigits: '',
            ok: false,
            message: `Drop the "00" prefix and start with ${PHONE_COUNTRY_CODE_LABEL}.`,
        };
    }

    if (digits.length === LOCAL_PHONE_DIGITS) {
        // Chinese mobile numbers start with 1. An 11-digit value starting with
        // the country code is almost always a truncated international number,
        // which would otherwise be stored as a wrong local number and never
        // receive SMS. Reject it rather than accept it silently.
        if (digits.startsWith(PHONE_COUNTRY_CODE)) {
            return {
                localDigits: '',
                ok: false,
                message: `That looks like a shortened ${PHONE_COUNTRY_CODE_LABEL} number. Enter ${INTERNATIONAL_PHONE_DIGITS} digits with the country code, or ${LOCAL_PHONE_DIGITS} without it.`,
            };
        }
        return { localDigits: digits, ok: true, message: '' };
    }

    if (digits.length === INTERNATIONAL_PHONE_DIGITS) {
        if (!digits.startsWith(PHONE_COUNTRY_CODE)) {
            return {
                localDigits: '',
                ok: false,
                message: `Only ${PHONE_COUNTRY_CODE_LABEL} numbers are supported right now.`,
            };
        }
        return {
            localDigits: digits.slice(PHONE_COUNTRY_CODE.length),
            ok: true,
            message: '',
        };
    }

    return {
        localDigits: '',
        ok: false,
        message: `A phone number needs ${LOCAL_PHONE_DIGITS} digits.`,
    };
}

/** True when the string is exactly 11 digits. */
export function isValidLocalPhone(raw: string | null | undefined): boolean {
    return parsePhoneInput(raw).ok;
}

/**
 * Builds the value sent to the API: "+" + country code + 11 local digits.
 * Returns null for empty or unusable input so callers decide what to send.
 */
export function toApiPhone(raw: string | null | undefined): string | null {
    const parsed = parsePhoneInput(raw);
    if (!parsed.ok) {
        return null;
    }
    return `${PHONE_COUNTRY_CODE_LABEL}${parsed.localDigits}`;
}

/**
 * Formats a stored number for display, e.g. "+86 153 0159 3392".
 * Anything unexpected is returned untouched so nothing is silently mangled.
 */
export function formatPhoneForDisplay(stored: string | null | undefined): string {
    const parsed = parsePhoneInput(stored);
    if (!parsed.ok) {
        return (stored ?? '').trim();
    }

    const local = parsed.localDigits;
    return `${PHONE_COUNTRY_CODE_LABEL} ${local.slice(0, 3)} ${local.slice(3, 7)} ${local.slice(7)}`;
}

/** The 11-digit local part of a stored number, for pre-filling the edit field. */
export function toLocalInputValue(stored: string | null | undefined): string {
    return parsePhoneInput(stored).localDigits;
}

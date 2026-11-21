/** Only an explicit unauthorized/forbidden response invalidates a session.
 * Transport failures (statusCode 0), timeouts and 5xx responses are transient
 * and must never clear stored credentials. */
export function isSessionInvalidError(error: unknown): boolean {
    const statusCode = (error as { statusCode?: number } | null | undefined)?.statusCode;
    return statusCode === 401 || statusCode === 403;
}

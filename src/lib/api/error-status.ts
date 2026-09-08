export function apiErrorStatus(error: unknown): 401 | 403 | 500 {
  if (
    error &&
    typeof error === "object" &&
    "name" in error &&
    error.name === "AuthError" &&
    "statusCode" in error &&
    (error.statusCode === 401 || error.statusCode === 403)
  ) {
    return error.statusCode;
  }
  return 500;
}

/**
 * Request body limits (SECURITY §6). JSON is the API's only body format: up to 1 MB, as SECURITY sets for
 * request bodies (uploads will get their own limit). URL-encoded forms are not used by any endpoint, so
 * they are capped low and parsed flat (`extended: false`, no nested objects). A larger body is answered
 * with 413 `PAYLOAD_TOO_LARGE` before any handler runs.
 */
export const JSON_BODY_LIMIT = '1mb';
export const URLENCODED_BODY_LIMIT = '16kb';

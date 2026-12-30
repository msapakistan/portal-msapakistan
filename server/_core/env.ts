export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  // Fail CLOSED: treat anything that is not an explicit "development" or "test"
  // as production. This prevents a bare Node host (e.g. Hostinger) that forgets
  // to set NODE_ENV from silently running in insecure dev mode — which would
  // otherwise enable the dev session-secret fallback and the dev-only account
  // creation routes. Only "development"/"test" opt out of production hardening.
  isProduction:
    process.env.NODE_ENV !== "development" && process.env.NODE_ENV !== "test",
  isDevelopment: process.env.NODE_ENV === "development",
  isTest: process.env.NODE_ENV === "test",
  s3Endpoint: process.env.S3_ENDPOINT ?? "",
  s3Bucket: process.env.S3_BUCKET ?? "",
  s3Region: process.env.S3_REGION ?? "auto",
  s3AccessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
  s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
  // Member portal configuration
  appsScriptUrl: process.env.MSAP_APPS_SCRIPT_URL ?? "",
  portalBaseUrl: process.env.PORTAL_BASE_URL ?? "",
  // Password setup token expiry (in milliseconds, default 24 hours)
  passwordSetupTokenExpiryMs: parseInt(process.env.PASSWORD_SETUP_TOKEN_EXPIRY_MS ?? "86400000", 10),
};

import { defineConfig } from "drizzle-kit";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run drizzle commands");
}

export default defineConfig({
  // Every MySQL schema file. schema.cms.ts is a Postgres draft and is not used.
  schema: [
    "./drizzle/schema.ts",
    "./drizzle/schema.!(cms).ts",
  ],
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    url: connectionString,
  },
});

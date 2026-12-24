import { customType } from "drizzle-orm/mysql-core";

/**
 * JSON column that reads the same on MySQL and MariaDB.
 *
 * MySQL returns JSON columns already parsed. MariaDB (used by Hostinger)
 * stores them as text and returns a string, so drizzle's built-in json()
 * would hand that raw string to the application.
 */
export const json = customType<{ data: unknown; driverData: unknown }>({
  dataType: () => "json",
  toDriver: value => JSON.stringify(value),
  fromDriver: value => {
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  },
});

/** Reads the required `--tenant <organization-id>` argument for maintenance scripts. There is no default tenant. */
export function tenantArg(usage: string): string {
  const i = process.argv.indexOf("--tenant");
  const value = i >= 0 ? process.argv[i + 1] : undefined;
  if (!value || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) {
    console.error(`Usage: ${usage}`);
    process.exit(2);
  }
  return value;
}

/** Development-only scripts (synthetic data) refuse to run against a production environment. */
export function refuseInProduction(what: string): void {
  if (process.env.NODE_ENV === "production") {
    console.error(`${what} writes synthetic data and is disabled when NODE_ENV=production.`);
    process.exit(1);
  }
}

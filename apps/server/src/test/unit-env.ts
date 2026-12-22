// Unit specs never read .env, so a dev machine and CI run them with the same config. These are only
// the values config/env.ts requires; nothing listens on port 1, so a spec can't reach a real database.
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://unit:unit@127.0.0.1:1/unit',
  JWT_SECRET: 'unit-spec-jwt-secret',
  ENCRYPTION_KEY: '0'.repeat(64),
});
export {};

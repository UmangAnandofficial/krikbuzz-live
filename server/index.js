import { makeApp } from './app.js'
const { env } = process
const service = await makeApp({
  file: env.DB_PATH || 'data/live.db',
  redisUrl: env.REDIS_URL,
  channel: env.REDIS_CHANNEL,
  auto: env.SIMULATOR !== 'off',
  seed: env.DEMO_SEED !== 'off',
  adminEmail: env.ADMIN_EMAIL,
  adminPassword: env.ADMIN_PASSWORD,
  model: env.AI_MODE !== 'off',
})
const port = Number(env.PORT || 3000)
service.server.listen(port, '0.0.0.0', () => console.log('Krikbuzz Live listening on ' + port))
for (const sig of ['SIGTERM', 'SIGINT'])
  process.once(sig, async () => {
    await service.close()
    process.exit(0)
  })

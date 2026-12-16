import express from 'express'
import { z } from 'zod'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { createClient } from '@supabase/supabase-js'

import { aiRoutes, ServiceError } from './ai.mjs'
import { siteRoutes } from './site.mjs'

const coords = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
const weatherURL = 'https://api.open-meteo.com/v1/forecast'
export async function getJSON(url, options = {}, timeout = 12000) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) })
  if (!response.ok) throw new Error('Remote service failed')
  return response.json()
}
export function installApi(app, dev) {
  const url = process.env.SUPABASE_URL || '',
    key = process.env.SUPABASE_PUBLISHABLE_KEY || ''
  if (!!url !== !!key || ((process.env.REQUIRE_AUTH === 'true' || process.env.RENDER === 'true') && !url))
    throw Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.')
  if (key && !key.startsWith('sb_publishable_')) {
    let role
    try {
      role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role
    } catch {}
    if (role !== 'anon') throw Error('Use only a Supabase publishable key.')
  }
  const db = url ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null
  if (process.env.RENDER) app.set('trust proxy', 1)
  if (!dev)
    app.use(
      helmet({
        contentSecurityPolicy: {
          directives: {
            'connect-src': ["'self'", ...(url ? [new URL(url).origin] : [])],
            'img-src': ["'self'", 'data:', 'blob:'],
            'upgrade-insecure-requests': null,
          },
        },
        strictTransportSecurity: process.env.RENDER ? undefined : false,
      }),
    )
  app.use('/api', (_, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/api/config', (_, res) => res.json({ url, key }))
  app.get('/healthz', (_, res) => res.set('Cache-Control', 'no-store').json({ ok: true }))
  app.use(
    '/api',
    rateLimit({
      windowMs: 60000,
      limit: 60,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'The request limit was reached. Wait a minute before trying again.' },
    }),
    async (req, res, next) => {
      if (req.get('sec-fetch-site') === 'cross-site')
        return res
          .status(403)
          .json({ error: 'Open GardenPlanner in its own tab before sending this request.' })
      if (req.method !== 'POST')
        return res.set('Allow', 'POST').status(405).json({ error: 'This request requires POST.' })
      if (!req.is('application/json')) return res.status(415).json({ error: 'This request requires JSON.' })
      if (db) {
        const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
        if (!token || !(await db.auth.getUser(token)).data.user)
          return res.status(401).json({ error: 'Sign in to continue.' })
      }
      next()
    },
    express.json({ limit: '3mb' }),
  )
  function route(path, schema, handler, failure) {
    app.post('/api/' + path, async (req, res) => {
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return res.status(400).json({ error: 'Check your entries and try again.' })
      try {
        res.json(await handler(parsed.data))
      } catch (e) {
        res.status(502).json({ error: e instanceof ServiceError ? e.message : failure })
      }
    })
  }
  route(
    'forecast',
    coords,
    async ({ lat, lon }) => {
      const params = new URLSearchParams({
        latitude: lat.toFixed(2),
        longitude: lon.toFixed(2),
        daily: 'temperature_2m_min,temperature_2m_max,precipitation_sum,weather_code',
        forecast_days: '10',
        temperature_unit: 'fahrenheit',
        precipitation_unit: 'inch',
        timezone: 'auto',
      })
      const data = await getJSON(weatherURL + '?' + params)
      if (!data.daily?.time?.length) throw Error()
      return data.daily
    },
    'Forecast unavailable. Using your frost date for now.',
  )
  aiRoutes(route, getJSON)
  siteRoutes(route, getJSON, coords)
  app.use('/api', (_, res) =>
    res.status(404).json({ error: 'This feature is unavailable in this version. Refresh the app.' }),
  )
  app.use('/api', (err, _req, res, _next) =>
    res.status(err.status === 413 ? 413 : 400).json({ error: 'The request could not be processed.' }),
  )
}

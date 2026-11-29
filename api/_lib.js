// 廣東話歇後語大挑戰 — API 共用工具
// 全部 endpoint 都係 JSON + CORS；KV 未設定就回 503，唔會 crash。
import { kv } from '@vercel/kv';

// Vercel KV 已棄用，改由 Upstash Redis（Marketplace 整合）提供；新整合只設
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN。@vercel/kv 嘅 kv 係 lazy
// proxy（第一次用先讀 env），所以喺呢度將 Upstash 變數對應返 KV_*，
// 同一個 client 兩種設定都用到；已有 KV_* 嗰陣唔會覆蓋。
if (!process.env.KV_REST_API_URL && process.env.UPSTASH_REDIS_REST_URL) {
  process.env.KV_REST_API_URL = process.env.UPSTASH_REDIS_REST_URL;
}
if (!process.env.KV_REST_API_TOKEN && process.env.UPSTASH_REDIS_REST_TOKEN) {
  process.env.KV_REST_API_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
}

export const MODES = [
  'practice', // 練習模式
  'timed', // 計時挑戰
  'weekly', // 每週挑戰賽
  'daily', // 每日一題
  'battle', // 朋友對戰
  'hard', // 高手亂鬥
  'category', // 分類挑戰
  'wrong', // 錯題重溫
  'level', // 闖關地圖
  'custom', // 自訂挑戰
];

export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export function sendJson(res, status, obj) {
  res.status(status).json(obj);
}

/** 係咪 OPTIONS 預檢：係就回 204，唔係就回 false 繼續處理。 */
export function handleOptions(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

/** 讀 JSON body：Vercel 預設已經 parse 好（object）；字串就再 parse；未 parse 就讀 stream。 */
export async function readJsonBody(req) {
  if (req.body != null) {
    if (typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string' && req.body.trim() !== '') {
      return JSON.parse(req.body);
    }
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text);
}

/** KV 係咪已連結（Vercel dashboard 連結 KV database 之後自動有呢兩個 env var）。 */
export function kvReady() {
  return Boolean(
    process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN,
  );
}

/** KV 未設定／連唔到就回 503 JSON，唔會掟 500 或者 crash。 */
export function kvUnavailable(res) {
  return sendJson(res, 503, {
    error: 'KV_UNAVAILABLE',
    message:
      '排行榜／統計後端未設定：請喺 Vercel dashboard 連結一個 KV database（Storage → Create Database → KV），再重新部署。',
  });
}

/**
 * 寬鬆 rate limit：每 IP 每 window 秒最多 limit 次。
 * 用 KV 計數，KV 壞咗就當通過（唔會因為限流而擋正常請求）。
 */
export async function rateLimit(ip, key, limit, windowSec) {
  try {
    const k = `rl:${key}:${ip}`;
    const n = await kv.incr(k);
    if (n === 1) await kv.expire(k, windowSec);
    return { allowed: n <= limit, count: n };
  } catch {
    return { allowed: true, count: 0 };
  }
}

export function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

export function isInt(n) {
  return typeof n === 'number' && Number.isInteger(n);
}

/** 今日香港日期 YYYY-MM-DD（Asia/Hong_Kong 時區）。 */
export function hkToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

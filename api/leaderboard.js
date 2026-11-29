// GET  /api/leaderboard — 頭 10 名
// POST /api/leaderboard — 上傳分數 {nickname, score, correct?, mode, level?, date?}
// 儲存喺 KV sorted set lb:global（分數做排名，member 係 JSON，保證每次上傳獨立）。
// 前端期望：array 或者 {entries|top|leaderboard|scores}，每行有 nickname、score、mode、date。
import { kv } from '@vercel/kv';
import {
  MODES,
  cors,
  sendJson,
  handleOptions,
  readJsonBody,
  kvReady,
  kvUnavailable,
  rateLimit,
  getClientIp,
  isInt,
  hkToday,
} from './_lib.js';

const KEY = 'lb:global';
const MAX_ENTRIES = 100; // 只保留頭 100 名，唔會無限增長
const MAX_SCORE = 100000; // 合理上限：防亂入天文數字

function parseEntry(member) {
  try {
    return JSON.parse(member);
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);

  if (!kvReady()) return kvUnavailable(res);

  try {
    if (req.method === 'GET') {
      const members = await kv.zrange(KEY, 0, 9, { rev: true });
      const entries = (members || [])
        .map(parseEntry)
        .filter(Boolean)
        .map((e) => ({
          nickname: e.nickname,
          score: e.score,
          correct: e.correct ?? null,
          mode: e.mode,
          level: e.level ?? 0,
          date: e.date,
        }));
      const total = await kv.zcard(KEY);
      return sendJson(res, 200, { entries, total });
    }

    if (req.method === 'POST') {
      const ip = getClientIp(req);
      const rl = await rateLimit(ip, 'leaderboard', 10, 60);
      if (!rl.allowed) {
        return sendJson(res, 429, {
          error: 'RATE_LIMITED',
          message: '上傳太密，休息一分鐘再試。',
        });
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'BAD_JSON', message: 'JSON 格式唔啱。' });
      }

      const nickname =
        typeof body.nickname === 'string' ? body.nickname.trim() : '';
      if (!nickname || nickname.length > 20) {
        return sendJson(res, 400, {
          error: 'BAD_NICKNAME',
          message: '名要 1–20 個字。',
        });
      }
      if (!isInt(body.score) || body.score < 0 || body.score > MAX_SCORE) {
        return sendJson(res, 400, {
          error: 'BAD_SCORE',
          message: `分數要係 0–${MAX_SCORE} 嘅整數。`,
        });
      }
      const mode = typeof body.mode === 'string' ? body.mode : 'timed';
      if (!MODES.includes(mode)) {
        return sendJson(res, 400, {
          error: 'BAD_MODE',
          message: 'mode 唔啱。',
        });
      }
      const correct =
        body.correct == null
          ? null
          : isInt(body.correct) && body.correct >= 0
            ? body.correct
            : null;
      if (body.correct != null && correct === null) {
        return sendJson(res, 400, {
          error: 'BAD_CORRECT',
          message: 'correct 要係非負整數。',
        });
      }
      const level =
        body.level == null
          ? 0
          : isInt(body.level) && body.level >= 0 && body.level <= 100
            ? body.level
            : null;
      if (level === null) {
        return sendJson(res, 400, {
          error: 'BAD_LEVEL',
          message: 'level 要係 0–100 嘅整數。',
        });
      }
      const date =
        typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
          ? body.date
          : hkToday();

      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        nickname,
        score: body.score,
        correct,
        mode,
        level,
        date,
        ts: Date.now(),
      };
      const member = JSON.stringify(entry);
      await kv.zadd(KEY, { score: body.score, member });
      // 只留頭 100 名
      await kv.zremrangebyrank(KEY, 0, -(MAX_ENTRIES + 1));
      const rank0 = await kv.zrevrank(KEY, member);
      return sendJson(res, 200, {
        ok: true,
        rank: rank0 == null ? null : rank0 + 1,
      });
    }

    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  } catch (err) {
    console.error('leaderboard error:', err);
    return kvUnavailable(res);
  }
}

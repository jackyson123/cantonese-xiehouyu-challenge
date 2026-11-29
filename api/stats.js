// GET  /api/stats — 玩法統計總數
// POST /api/stats — 每場完結送一次 {mode, questions, correct, wrong[]}
//   wrong 係 "上半句|下半句" 字串（前端 itemId 格式），用嚟計每題答錯次數。
// 全部計數存喺 KV，restart 都唔會唔見。
// 前端期望：{totalGames|totalPlays, totalAnswers|totalQuestions, byMode|modes,
//   hardest|hardestQuestions:[{q|question, a|answer, wrongRate|rate, attempts|plays}]}
import fs from 'node:fs';
import path from 'node:path';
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
} from './_lib.js';

const K_GAMES = 'stats:games';
const K_ANSWERS = 'stats:answers';
const K_CORRECT = 'stats:correct';
const K_MODES = 'stats:modes'; // hash: mode -> 場數
const K_WRONG = 'stats:wrong'; // sorted set: "q|a" -> 答錯次數

let qCountCache = null;
function questionCount() {
  if (qCountCache) return qCountCache;
  try {
    const file = path.join(process.cwd(), 'assets', 'questions.json');
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = Array.isArray(doc) ? doc : doc.questions;
    qCountCache = Array.isArray(list) && list.length ? list.length : 200;
  } catch {
    qCountCache = 200;
  }
  return qCountCache;
}

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);

  if (!kvReady()) return kvUnavailable(res);

  try {
    if (req.method === 'POST') {
      const ip = getClientIp(req);
      const rl = await rateLimit(ip, 'stats', 30, 60);
      if (!rl.allowed) {
        return sendJson(res, 429, {
          error: 'RATE_LIMITED',
          message: '送得太密，休息一陣再試。',
        });
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'BAD_JSON', message: 'JSON 格式唔啱。' });
      }

      const mode = typeof body.mode === 'string' ? body.mode : '';
      if (!MODES.includes(mode)) {
        return sendJson(res, 400, { error: 'BAD_MODE', message: 'mode 唔啱。' });
      }
      const questions = body.questions;
      if (!isInt(questions) || questions < 0 || questions > 1000) {
        return sendJson(res, 400, {
          error: 'BAD_QUESTIONS',
          message: 'questions 要係 0–1000 嘅整數。',
        });
      }
      const correct = body.correct;
      if (!isInt(correct) || correct < 0 || correct > questions) {
        return sendJson(res, 400, {
          error: 'BAD_CORRECT',
          message: 'correct 要係 0–questions 嘅整數。',
        });
      }
      const wrong = Array.isArray(body.wrong) ? body.wrong : [];
      if (wrong.length > 100 || wrong.some((w) => typeof w !== 'string' || w.length > 200)) {
        return sendJson(res, 400, {
          error: 'BAD_WRONG',
          message: 'wrong 最多 100 個，每個最多 200 字。',
        });
      }

      await kv.incr(K_GAMES);
      if (questions > 0) await kv.incrby(K_ANSWERS, questions);
      if (correct > 0) await kv.incrby(K_CORRECT, correct);
      await kv.hincrby(K_MODES, mode, 1);
      for (const w of wrong) {
        await kv.zincrby(K_WRONG, 1, w);
      }
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET') {
      const [games, answers, correct, byMode, wrongMembers] = await Promise.all([
        kv.get(K_GAMES),
        kv.get(K_ANSWERS),
        kv.get(K_CORRECT),
        kv.hgetall(K_MODES),
        kv.zrange(K_WRONG, 0, 9, { rev: true }),
      ]);
      const totalGames = Number(games) || 0;
      const totalAnswers = Number(answers) || 0;
      const totalCorrect = Number(correct) || 0;
      const modes = byMode || {};

      // 每題被答次數只能估算：總答題數平均分落 200 題（題目隨機出）。
      const attemptsEst = Math.max(1, Math.round(totalAnswers / questionCount()));
      const hardest = [];
      for (const member of wrongMembers || []) {
        const wrongCount = Number(await kv.zscore(K_WRONG, member)) || 0;
        const [q, a] = String(member).split('|');
        hardest.push({
          q: q || String(member),
          a: a || '',
          wrong: wrongCount,
          wrongRate: Math.min(1, wrongCount / attemptsEst),
          attempts: attemptsEst,
        });
      }

      const out = {
        totalGames,
        totalAnswers,
        totalCorrect,
        byMode: modes,
        hardest,
        // 兼容前端其他寫法
        totalPlays: totalGames,
        totalQuestions: totalAnswers,
        modes,
        hardestQuestions: hardest,
      };
      return sendJson(res, 200, out);
    }

    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  } catch (err) {
    console.error('stats error:', err);
    return kvUnavailable(res);
  }
}

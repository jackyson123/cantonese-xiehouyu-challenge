// GET /api/daily — 今日一題（全球同一題）
// 用香港日期（Asia/Hong_Kong）做種子揀題，全日固定，過咗午夜就換新題。
// 唔用 KV，只讀部署入面嘅 assets/questions.json（vercel.json 用 includeFiles 打包）。
// 前端期望：{index} 或者 {questionIndex} 或者 {question:{q...}} 或者 {q}——呢度三樣都俾齊。
import fs from 'node:fs';
import path from 'node:path';
import { cors, sendJson, handleOptions, hkToday } from './_lib.js';

let cache = null; // warm invocation 唔使次次讀檔

function loadQuestions() {
  if (cache) return cache;
  const file = path.join(process.cwd(), 'assets', 'questions.json');
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const list = Array.isArray(doc) ? doc : doc.questions;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('questions.json 冇題目');
  }
  cache = list;
  return list;
}

/** FNV-1a hash：同一日一定出同一個 index。 */
function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  }

  try {
    const list = loadQuestions();
    const date = hkToday(); // YYYY-MM-DD（香港時區）
    const index = hashStr(date) % list.length;
    const q = list[index];
    return sendJson(res, 200, {
      date,
      index,
      questionIndex: index,
      q: q.q,
      question: {
        q: q.q,
        a: q.a,
        m: q.m,
        c: q.c,
        d: q.d,
        jyutping: q.jyutping,
        origin: q.origin,
        example: q.example,
      },
    });
  } catch (err) {
    console.error('daily error:', err);
    return sendJson(res, 503, {
      error: 'QUESTIONS_UNAVAILABLE',
      message: '題庫讀唔到，請檢查部署入面有冇 assets/questions.json。',
    });
  }
}

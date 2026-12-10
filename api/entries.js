import { listDates } from './_lib/db.js';
import { runScrape } from './_lib/job.js';
import { TRACKS, todayKst, addDays } from './_lib/scrape.js';

let lastVisitScrape = 0;

export default async function handler(req, res) {

  const track = req.query.track || 'main';
  if (!TRACKS[track]) return res.status(400).json({ error: 'invalid track' });

  try {
    const today = todayKst();
    let dates = await listDates(track, today);

    // 자정이 지났는데 Cron 이 아직이면, 첫 방문자가 오늘자(+ 혹시 빠진 어제자)를 바로 채운다 (1~2초)
    // 원본 사이트가 아직 미공개일 때 요청마다 두드리지 않도록 인스턴스당 45초 간격 제한
    // (화면은 오늘자가 없으면 잠시 뒤 다시 물어봄 — app.js scheduleTodayCheck)
    if (dates[0] !== today && Date.now() - lastVisitScrape > 45 * 1000) {
      lastVisitScrape = Date.now();
      const result = await runScrape({ source: 'vercel-visit', dates: [addDays(today, -1), today] });
      if (result.scraped.length) dates = await listDates(track, today);
    }

    res.setHeader('Cache-Control', 'private, no-cache');
    res.status(200).json({ track, today, dates });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'db error' });
  }
}

// GitHub Actions가 정해진 시간에 실행해서 폰으로 알림을 보내요.
// 저장소 Secret PUSH_CONFIG 에 앱의 "폰 알림 켜기"에서 복사한 글을 넣어 두면 돼요.
// 기기가 여러 대면 [ {…}, {…} ] 처럼 대괄호로 묶어서 넣어도 돼요.
const webpush = require('web-push');
const raw = (process.env.PUSH_CONFIG || '').trim();
if (!raw) { console.log('PUSH_CONFIG 가 없어서 건너뜀 (Settings → Secrets → Actions 에 넣어 주세요)'); process.exit(0); }
let list;
try { list = JSON.parse(raw); } catch (e) { console.error('PUSH_CONFIG 가 올바른 JSON이 아니에요. 앱에서 복사한 글을 그대로 붙여넣어 주세요.'); process.exit(1); }
if (!Array.isArray(list)) list = [list];
// 한국 시간 기준 아침(5~10시)이면 날씨·운세를 챙기는 아침 인사
const kstHour = (new Date().getUTCHours() + 9) % 24;
const kind = process.env.PUSH_KIND || (kstHour >= 5 && kstHour < 10 ? 'morning' : kstHour < 5 ? 'night' : 'sun');
const payload = JSON.stringify({ kind, body: kind === 'morning' ? '좋은 아침 ♡' : kind === 'night' ? '잘 자 ♡' : '메시지가 왔어요 ♡' });
(async () => {
  let ok = 0;
  for (const c of list) {
    try {
      await webpush.sendNotification(c.subscription, payload, {
        TTL: 3 * 3600, urgency: 'normal',
        vapidDetails: { subject: process.env.PUSH_SUBJECT || 'https://github.com/', publicKey: c.vapid.publicKey, privateKey: c.vapid.privateKey },
      });
      ok++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) console.error('이 기기의 알림 구독이 끝났어요. 앱에서 "폰 알림 켜기"를 다시 눌러 새 글로 바꿔 주세요.');
      else console.error('보내기 실패:', e.statusCode, e.body || e.message);
    }
  }
  console.log(`${kind} 알림 ${ok}/${list.length}개 보냄`);
  if (!ok) process.exit(1);
})();

// Vercel Serverless Function — 견적문의 폼 제출 처리
// 1) Supabase에 저장  2) 관리자에게 Resend로 이메일 알림
// 폼 항목: 차종(car_type) · 연식(car_year) · 연락처(phone) · 관심 필름(film_type) · 문의(message)

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const { car_type, car_year, phone, film_type, message, agree } = req.body || {};

  if (!car_type || !phone || !agree) {
    return res.status(400).json({ ok: false, error: '필수 항목이 누락되었습니다.' });
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  const ADMIN_EMAIL = process.env.ADMIN_EMAIL;

  // 저장과 메일은 서로 독립적으로 처리한다. DB가 멈춰도 문의 내용은 메일로 전달된다.
  let saved = false;
  try {
    const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/quote_requests`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ car_type, car_year, phone, film_type, message }),
    });
    saved = dbRes.ok;
    if (!saved) console.error('Supabase insert failed:', await dbRes.text());
  } catch (dbErr) {
    console.error('Supabase unreachable:', dbErr);
  }

  let mailed = false;
  if (RESEND_API_KEY && ADMIN_EMAIL) {
    try {
      const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const mailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'onboarding@resend.dev',
          to: ADMIN_EMAIL,
          subject: `[COSMIC SHIELD]${saved ? '' : '[DB 저장 실패]'} 새 견적문의 - ${car_type}${car_year ? ` (${car_year})` : ''}`,
          html: `
            <h2>새 견적문의가 접수되었습니다</h2>
            ${saved ? '' : '<p><b>주의: 데이터베이스에 저장되지 않아 관리자 페이지에는 보이지 않습니다. 이 메일을 보관하고 Supabase 상태를 확인해주세요.</b></p>'}
            <p><b>차종:</b> ${esc(car_type)}</p>
            <p><b>연식:</b> ${esc(car_year || '-')}</p>
            <p><b>연락처:</b> ${esc(phone)}</p>
            <p><b>관심 필름:</b> ${esc(film_type || '-')}</p>
            <p><b>문의사항:</b> ${esc(message || '-')}</p>
          `,
        }),
      });
      mailed = mailRes.ok;
      if (!mailed) console.error('Resend email failed:', await mailRes.text());
    } catch (mailErr) {
      console.error('Resend unreachable:', mailErr);
    }
  }

  if (!saved && !mailed) {
    return res.status(502).json({ ok: false, error: '접수에 실패했습니다. 잠시 후 다시 시도하시거나 010-7455-7597로 연락해주세요.' });
  }
  return res.status(200).json({ ok: true });
};

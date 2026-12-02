import { createClient } from '@supabase/supabase-js'

// 새 가록 서버(galog-rebuild, 서울). 아래 키는 「공개용(publishable)」 키입니다.
// 브라우저에 그대로 실려 가도록 만들어진 키이고, 무엇을 볼 수 있는지는 서버 규칙(RLS)이 정합니다.
// 서버 관리용 키 · DB 비밀번호는 절대 여기에 두지 않습니다.
const SUPABASE_URL = 'https://legyxvczhuririydekhn.supabase.co'
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_3fRrdw9xz8yfiEjtkbEhTA_3dxFjk4Y'

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'galog.auth' },
})

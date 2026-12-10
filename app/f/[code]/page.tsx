import Link from 'next/link'
import { notFound } from 'next/navigation'
import { people, publicPerson } from '@/lib/friends'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { normalizeInviteCode } from '@/lib/trainer'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'RepTrack — zaproszenie do znajomych',
  robots: { index: false, follow: false },
}

/**
 * Target of a friend's QR code when it's scanned with the phone camera instead of the app:
 * who invites, their code, and where to get the app.
 */
export default async function FriendInvitePage({ params }: { params: { code: string } }) {
  const code = normalizeInviteCode(params.code)
  if (!code) notFound()
  const { data } = await supabaseAdmin().from('profiles').select('id').eq('friend_code', code).maybeSingle()
  if (!data) notFound()
  const name = publicPerson(data.id, (await people([data.id])).get(data.id)).name.split(' ')[0]

  return (
    <main className="min-h-screen bg-[#080808] text-[#f0ece4] font-dm-sans flex items-center justify-center px-5">
      <div className="max-w-sm w-full rounded-2xl border border-[#262626] bg-[#111] p-6 text-center space-y-4">
        <p className="font-syne font-extrabold text-lg">Rep<span className="text-[#c8f53a]">Track</span></p>
        <h1 className="font-syne text-2xl font-extrabold">{name} zaprasza Cię do znajomych</h1>
        <p className="text-sm text-[#999]">Zainstaluj aplikację, a potem w Profilu → Znajomi wpisz kod:</p>
        <p className="font-mono text-3xl tracking-[6px] text-[#c8f53a]">{code}</p>
        <Link href="/android" className="block rounded-lg bg-[#c8f53a] py-3 font-bold text-[#0a0a0a]">Pobierz aplikację</Link>
        <p className="text-[12px] text-[#666]">Masz już aplikację? Zeskanuj ten kod w Profilu → Znajomi.</p>
      </div>
    </main>
  )
}

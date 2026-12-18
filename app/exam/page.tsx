'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useRef, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { generateOptionOrders, displayToOriginal, DEFAULT_ORDER } from '@/lib/shuffle'

type Q = {
  id: string;
  number: number;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_image_a?: string | null;
  option_image_b?: string | null;
  option_image_c?: string | null;
  option_image_d?: string | null;
  image_url?: string | null;
}
type S = {
  id: string;
  status: 'active'|'locked'|'finished';
  exam_id: string;
  started_at: string;
  score: number | null;
  option_orders?: Record<string, string[]> | null;
}

const LOCK_AFTER_MS = 30_000
const POLL_ACTIVE_MS = 60_000
const POLL_LOCKED_MS = 10_000
const MAX_MINUTES = 80

const pendingKey = (sid: string) => `pending_answers_${sid}`

export default function ExamPage() {
  const router = useRouter()
  const [session, setSession] = useState<S | null>(null)
  const [questions, setQuestions] = useState<Q[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [showWarning, setShowWarning] = useState(false)
  const [warnLeft, setWarnLeft] = useState(30)

  const [studentName, setStudentName] = useState('')
  const [studentSchool, setStudentSchool] = useState('')

  const [timeElapsed, setTimeElapsed] = useState(0)
  const [examDuration, setExamDuration] = useState(MAX_MINUTES)
  const [minimumMinutes, setMinimumMinutes] = useState(60)
  const [examToken, setExamToken] = useState('')
  const [inputToken, setInputToken] = useState('')
  const [currentIdx, setCurrentIdx] = useState(0)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isAutoSubmitting, setIsAutoSubmitting] = useState(false)

  const [showWelcome, setShowWelcome] = useState(true)
  const [examId, setExamId] = useState<string>('')
  const [isStarting, setIsStarting] = useState(false)

  const [activeSession, setActiveSession] = useState<number>(0)
  const [schoolSessions, setSchoolSessions] = useState<Record<string, number>>({})

  const hideTimer = useRef<number | null>(null)
  const warnInterval = useRef<number | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  const answersRef = useRef<Record<string, string>>({})
  useEffect(() => { answersRef.current = answers }, [answers])
  const autoSubmittingRef = useRef(false)

  // ---------- Antrean localStorage ----------
  const readPending = (sid: string): Record<string, string> => {
    try {
      const raw = localStorage.getItem(pendingKey(sid))
      return raw ? JSON.parse(raw) : {}
    } catch {
      return {}
    }
  }

  const writePending = (sid: string, map: Record<string, string>) => {
    try {
      if (Object.keys(map).length === 0) localStorage.removeItem(pendingKey(sid))
      else localStorage.setItem(pendingKey(sid), JSON.stringify(map))
    } catch {}
  }

  const flushPending = useCallback(async (sid: string) => {
    const pending = readPending(sid)
    const entries = Object.entries(pending)
    if (entries.length === 0) return true

    const rows = entries.map(([qid, choice]) => ({
      session_id: sid,
      question_id: qid,
      choice,
      updated_at: new Date().toISOString(),
    }))

    const { error } = await supabase
      .from('answers')
      .upsert(rows, { onConflict: 'session_id,question_id' })

    if (error) {
      console.warn('flushPending gagal:', error.message)
      return false
    }

    writePending(sid, {})
    return true
  }, [])

  // ---------- Finalisasi sesi ----------
  const finishSession = useCallback(async (sid: string, elapsedSeconds: number, localMap?: Record<string, string>) => {
    if (autoSubmittingRef.current) return
    autoSubmittingRef.current = true
    setIsAutoSubmitting(true)

    await flushPending(sid)

    const sourceMap = localMap ?? answersRef.current
    const rows = Object.entries(sourceMap).map(([qid, choice]) => ({
      session_id: sid,
      question_id: qid,
      choice,
      updated_at: new Date().toISOString(),
    }))
    if (rows.length > 0) {
      const { error } = await supabase
        .from('answers')
        .upsert(rows, { onConflict: 'session_id,question_id' })
      if (error) console.warn('finishSession upsert gagal:', error.message)
    }

    const { error } = await supabase
      .from('sessions')
      .update({
        status: 'finished',
        finished_at: new Date().toISOString(),
        duration_seconds: elapsedSeconds,
      })
      .eq('id', sid)

    if (!error) {
      const { data: updatedSess } = await supabase
        .from('sessions')
        .select('*')
        .eq('id', sid)
        .single()
      if (updatedSess) setSession(updatedSess as S)
      if (document.fullscreenElement) document.exitFullscreen()
    } else {
      console.warn('Gagal menutup sesi:', error.message)
    }
    setIsAutoSubmitting(false)
    autoSubmittingRef.current = false
  }, [flushPending])

  // ---------- 1. INIT DATA ----------
  useEffect(() => {
    (async () => {
      const { data: { session: authSession } } = await supabase.auth.getSession()
      if (!authSession) return router.push('/')
      const user = authSession.user

      const { data: prof } = await supabase
        .from('profiles')
        .select('full_name, sekolah, role')
        .eq('id', user.id)
        .single()

      if (prof && prof.role !== 'siswa') {
        alert('Anda login sebagai Pengawas/Admin. Anda tidak bisa mengikuti ujian.')
        router.push('/dashboard')
        return
      }

      if (prof) {
        setStudentName(prof.full_name)
        setStudentSchool(prof.sekolah)
      }

      const { data: sett } = await supabase
        .from('settings')
        .select('active_session, school_sessions')
        .eq('id', 1)
        .single()
      if (sett) {
        setActiveSession(sett.active_session ?? 0)
        setSchoolSessions(sett.school_sessions && typeof sett.school_sessions === 'object' ? sett.school_sessions : {})
      }

      const { data: exam } = await supabase
        .from('exams')
        .select('*')
        .eq('is_open', true)
        .limit(1)
        .single()
      if (!exam) return alert('Tidak ada ujian aktif')

      const dur = exam.duration_minutes && exam.duration_minutes > 0
        ? Math.min(exam.duration_minutes, MAX_MINUTES)
        : MAX_MINUTES
      setExamDuration(dur)

      if (exam.minimum_minutes !== undefined) setMinimumMinutes(exam.minimum_minutes)
      if (exam.token) setExamToken(exam.token)
      setExamId(exam.id)

      const { data: qs } = await supabase
        .from('questions_untuk_siswa')
        .select('*')
        .eq('exam_id', exam.id)
        .order('number')
      if (qs) setQuestions(qs as Q[])

      const { data: sess } = await supabase
        .from('sessions')
        .select('*')
        .eq('user_id', user.id)
        .eq('exam_id', exam.id)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (sess) {
        setSession(sess as S)
        setShowWelcome(false)

        const { data: ans } = await supabase
          .from('answers')
          .select('question_id, choice')
          .eq('session_id', sess.id)
        const map: Record<string, string> = {}
        ans?.forEach((a: any) => { map[a.question_id] = a.choice })

        const pending = readPending(sess.id)
        Object.entries(pending).forEach(([qid, choice]) => { map[qid] = choice })
        setAnswers(map)
        answersRef.current = map

        flushPending(sess.id)

        const startTime = new Date(sess.started_at).getTime()
        const elapsed = Math.floor((Date.now() - startTime) / 1000)
        if (sess.status === 'active' && elapsed >= dur * 60) {
          finishSession(sess.id, elapsed, map)
        }
      }
    })()
  }, [router, flushPending, finishSession])

  // ---------- Saat kembali online ----------
  useEffect(() => {
    const onOnline = () => { if (session?.id) flushPending(session.id) }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [session?.id, flushPending])

  // ---------- Flush pending berkala ----------
  useEffect(() => {
    if (!session || session.status !== 'active') return
    const id = setInterval(() => { flushPending(session.id) }, 10000)
    return () => clearInterval(id)
  }, [session, flushPending])

  // ---------- 2. KAMERA PENGAWAS ----------
  useEffect(() => {
    if (session?.status === 'active') {
      navigator.mediaDevices.getUserMedia({ video: true })
        .then(stream => { if (videoRef.current) videoRef.current.srcObject = stream })
        .catch(err => console.log('Akses kamera ditolak', err))
    }
    return () => {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream
        stream.getTracks().forEach(track => track.stop())
      }
    }
  }, [session?.status])

  // ---------- 3. BLOKIR KLIK KANAN & COPY ----------
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => e.preventDefault()
    const handleCopy = (e: ClipboardEvent) => e.preventDefault()
    document.addEventListener('contextmenu', handleContextMenu)
    document.addEventListener('copy', handleCopy)
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu)
      document.removeEventListener('copy', handleCopy)
    }
  }, [])

  // ---------- 4. MULAI UJIAN ----------
  const handleStartExam = async () => {
    if (inputToken.toUpperCase() !== examToken.toUpperCase()) {
      return alert('Token Ujian Salah! Silakan tanya pengawas.')
    }

    if (activeSession > 0 && studentSchool) {
      const schSession = schoolSessions[studentSchool]
      if (schSession !== activeSession) {
        return alert(`Sekolah Anda (${studentSchool}) belum masuk sesi ujian yang aktif (Sesi ${activeSession}). Mohon menunggu jadwal gelombang dari pengawas.`)
      }
    }

    setIsStarting(true)
    try {
      if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
    } catch {}

    const { data: { session: authSession } } = await supabase.auth.getSession()
    if (!authSession) { setIsStarting(false); return router.push('/') }
    const user = authSession.user

    const optionOrders = generateOptionOrders(questions.map(q => ({ id: q.id })))

    const { data: newSess, error: insErr } = await supabase
      .from('sessions')
      .insert({
        user_id: user.id,
        exam_id: examId,
        option_orders: optionOrders,
      })
      .select()
      .single()

    if (insErr) {
      alert('Gagal memulai ujian: ' + insErr.message)
      setIsStarting(false)
      return
    }

    if (newSess) {
      setSession(newSess as S)
      setShowWelcome(false)
    }
    setIsStarting(false)
  }

  // ---------- 5. TIMER & AUTO-SUBMIT ----------
  useEffect(() => {
    if (!session || session.status !== 'active') return
    const startTime = new Date(session.started_at).getTime()
    const maxSeconds = examDuration * 60

    const interval = setInterval(() => {
      const diffInSeconds = Math.max(0, Math.floor((Date.now() - startTime) / 1000))
      setTimeElapsed(diffInSeconds)

      if (diffInSeconds >= maxSeconds) {
        clearInterval(interval)
        finishSession(session.id, diffInSeconds, answersRef.current)
      }
    }, 1000)
    return () => clearInterval(interval)
  }, [session, examDuration, finishSession])

  // ---------- 6. DETEKSI PINDAH TAB ----------
  useEffect(() => {
    if (!session || session.status !== 'active') return
    let hiddenTime: number | null = null

    const onVis = async () => {
      if (document.hidden) {
        hiddenTime = Date.now()
        setShowWarning(true)
        setWarnLeft(30)

        warnInterval.current = window.setInterval(() => {
          if (hiddenTime) {
            const elapsed = Math.floor((Date.now() - hiddenTime) / 1000)
            setWarnLeft(Math.max(0, 30 - elapsed))
          }
        }, 500)

        hideTimer.current = window.setTimeout(async () => {
          const { data } = await supabase.rpc('lock_my_session', { p_session_id: session.id })
          if (data === 'locked') setSession(s => s ? { ...s, status: 'locked' } : s)
          setShowWarning(false)
          if (warnInterval.current) clearInterval(warnInterval.current)
        }, LOCK_AFTER_MS)
      } else {
        if (hiddenTime) {
          const elapsed = Math.floor((Date.now() - hiddenTime) / 1000)
          if (elapsed >= 30) {
            await supabase.rpc('lock_my_session', { p_session_id: session.id })
            setSession(s => s ? { ...s, status: 'locked' } : s)
          }
        }
        if (hideTimer.current) clearTimeout(hideTimer.current)
        if (warnInterval.current) clearInterval(warnInterval.current)
        setShowWarning(false)
        hiddenTime = null
      }
    }

    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [session])

  // ---------- 7. POLLING STATUS ----------
  useEffect(() => {
    if (!session) return
    const interval = session.status === 'locked' ? POLL_LOCKED_MS : POLL_ACTIVE_MS
    const id = setInterval(async () => {
      const { data } = await supabase.from('sessions').select('status').eq('id', session.id).single()
      if (data?.status && data.status !== session.status) setSession(s => s ? { ...s, status: data.status } : s)
    }, interval)
    return () => clearInterval(id)
  }, [session])

  // ---------- 8. SIMPAN JAWABAN ----------
  const saveAnswer = useCallback(async (qid: string, displayLabel: string) => {
    if (!session) return
    const order = session.option_orders?.[qid] ?? DEFAULT_ORDER
    const originalLabel = displayToOriginal(displayLabel, order)

    setAnswers(a => {
      const next = { ...a, [qid]: originalLabel }
      answersRef.current = next
      const pending = readPending(session.id)
      pending[qid] = originalLabel
      writePending(session.id, pending)
      return next
    })

    const { error } = await supabase
      .from('answers')
      .upsert({
        session_id: session.id,
        question_id: qid,
        choice: originalLabel,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'session_id,question_id' })

    if (!error) {
      const pending = readPending(session.id)
      delete pending[qid]
      writePending(session.id, pending)
    }
  }, [session])

  // ---------- 9. SUBMIT MANUAL ----------
  const handleSubmit = async () => {
    if (!session) return
    if (Math.floor(timeElapsed / 60) < minimumMinutes) {
      return alert(`Minimal pengerjaan adalah ${minimumMinutes} menit.`)
    }
    if (Object.keys(answers).length < questions.length) {
      return alert('Masih ada soal yang belum dijawab!')
    }
    if (!confirm('Yakin ingin mengumpulkan?')) return

    setIsSubmitting(true)
    await finishSession(session.id, timeElapsed, answersRef.current)
    setIsSubmitting(false)
  }

  const formatRemainingTime = () => {
    const remaining = Math.max(0, (examDuration * 60) - timeElapsed)
    return `${Math.floor(remaining / 3600).toString().padStart(2, '0')}:${Math.floor((remaining % 3600) / 60).toString().padStart(2, '0')}:${(remaining % 60).toString().padStart(2, '0')}`
  }

  // ---------- HALAMAN INSTRUKSI ----------
  if (!session && showWelcome) return (
    <main className="min-h-screen bg-gray-100 flex items-center justify-center p-6 select-none">
      <div className="bg-white p-8 rounded-lg shadow-lg max-w-2xl w-full">
        <div className="bg-blue-600 text-white p-4 rounded-lg mb-6 text-center">
          <h2 className="text-xl font-bold">{studentName}</h2>
          <p className="text-blue-100">{studentSchool}</p>
        </div>

        <h1 className="text-3xl font-bold text-center mb-6 text-gray-800">Instruksi Ujian</h1>
        <div className="space-y-4 mb-8 text-gray-700">
          <div className="flex items-start"><span className="text-xl mr-3">📝</span><p>Ujian ini terdiri dari <strong>{questions.length} soal</strong> Pilihan Ganda.</p></div>
          <div className="flex items-start"><span className="text-xl mr-3">⏱️</span><p>Waktu pengerjaan maksimal <strong>{examDuration} menit</strong>.</p></div>
          <div className="flex items-start"><span className="text-xl mr-3">🔒</span><p>Minimal pengerjaan <strong>{minimumMinutes} menit</strong>.</p></div>
          <div className="flex items-start p-4 bg-red-50 border border-red-200 rounded-md mt-4">
            <span className="text-2xl mr-3">⚠️</span>
            <div><p className="font-bold text-red-700">PERINGATAN KERAS!</p><p className="text-red-600 text-sm">Dilarang berpindah tab. Sistem akan <strong>mengunci ujian</strong> jika Anda keluar lebih dari 30 detik.</p></div>
          </div>
        </div>

        <div className="mb-6 bg-blue-50 p-4 rounded-lg border border-blue-200 text-center">
          <label className="block font-bold text-blue-900 mb-2">Masukkan Token Ujian dari Pengawas:</label>
          <input type="text" value={inputToken} onChange={e => setInputToken(e.target.value)} className="w-full md:w-1/2 mx-auto block border-2 border-blue-400 p-3 rounded text-center text-2xl font-mono uppercase tracking-widest focus:outline-none focus:border-blue-600" placeholder="TOKEN..." />
        </div>

        <button onClick={handleStartExam} disabled={isStarting} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 rounded-lg text-lg shadow-md">
          {isStarting ? 'Mempersiapkan...' : 'Saya Mengerti & Mulai Ujian'}
        </button>
      </div>
    </main>
  )

  if (!session) return <p className="p-6">Memuat data soal…</p>

  // ---------- HALAMAN TERKUNCI ----------
  if (session.status === 'locked') return (
    <main className="min-h-screen flex items-center justify-center bg-red-50 select-none">
      <div className="text-center p-8 bg-white rounded shadow max-w-md border-t-8 border-red-600">
        <h1 className="text-2xl font-bold text-red-700">🔒 Ujian Terkunci</h1>
        <p className="mt-3">Anda terdeteksi meninggalkan halaman ujian lebih dari 30 detik.</p>
        <p className="mt-2 text-sm text-gray-600">Hubungi pengawas di ruangan Anda untuk membuka kunci.</p>
      </div>
    </main>
  )

  // ---------- HALAMAN SELESAI (TANPA NILAI) ----------
  if (session.status === 'finished') return (
    <main className="min-h-screen flex items-center justify-center bg-green-50 select-none">
      <div className="text-center p-8 bg-white rounded shadow max-w-md w-full border-4 border-green-500">
        <h1 className="text-3xl font-bold text-green-700 mb-2">Ujian Selesai!</h1>
        <div className="bg-gray-50 p-3 rounded mb-6 border">
          <p className="text-sm text-gray-600">Peserta:</p>
          <p className="font-bold text-lg">{studentName}</p>
          <p className="text-sm text-gray-500">{studentSchool}</p>
        </div>
        <div className="bg-green-100 p-6 rounded-lg mb-6 border border-green-300">
          <p className="text-lg font-bold text-green-800 leading-relaxed">
            Alhamdulillah ujian selesai, nilai menunggu pengumuman dari Panitia Try Out.
          </p>
        </div>

        <button
          onClick={async () => {
            if (videoRef.current && videoRef.current.srcObject) {
              const stream = videoRef.current.srcObject as MediaStream
              stream.getTracks().forEach(track => track.stop())
            }
            await supabase.auth.signOut()
            router.push('/')
          }}
          className="bg-red-600 hover:bg-red-700 text-white px-6 py-3 rounded font-bold w-full transition"
        >
          Logout & Kembali ke Login
        </button>
      </div>
    </main>
  )

  const currentQ = questions[currentIdx]
  const timeRemainingSeconds = (examDuration * 60) - timeElapsed
  const isTimeUp = Math.floor(timeElapsed / 60) >= minimumMinutes

  const currentOrder = session.option_orders?.[currentQ?.id ?? ''] ?? DEFAULT_ORDER

  // ---------- HALAMAN UJIAN ----------
  return (
    <main className="p-6 max-w-5xl mx-auto flex flex-col md:flex-row gap-6 select-none">
      <div className="fixed top-4 left-4 z-50 border-4 border-red-600 rounded-lg overflow-hidden shadow-2xl bg-black w-32 h-24 md:w-40 md:h-32">
        <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover opacity-80" />
        <div className="absolute bottom-0 w-full bg-red-600 text-white text-[10px] text-center font-bold py-1">🔴 MEREKAM</div>
      </div>

      {showWarning && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="bg-white p-8 rounded max-w-md text-center border-4 border-red-500">
            <h2 className="text-3xl font-bold text-red-600 animate-pulse">⚠️ JANGAN TINGGALKAN HALAMAN!</h2>
            <p className="mt-4 text-xl">Kembali dalam <b className="text-3xl text-red-700">{warnLeft}</b> detik atau ujian akan terkunci.</p>
          </div>
        </div>
      )}

      <div className="flex-1">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 bg-gray-100 p-4 rounded shadow-sm gap-2">
          <div>
            <h1 className="text-lg font-bold text-gray-800">{studentName}</h1>
            <p className="text-xs text-gray-500">{studentSchool}</p>
          </div>
          <div className={`text-lg font-mono font-bold px-3 py-1 rounded ${timeRemainingSeconds < 300 ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-blue-100 text-blue-700'}`}>
            ⏱ {formatRemainingTime()}
          </div>
        </div>

        {currentQ && (
          <div className="p-6 border rounded shadow-sm bg-white">
            <p className="font-medium text-lg mb-4">{currentIdx + 1}. {currentQ.question}</p>

            {currentQ.image_url && (
              <div className="w-full flex justify-center mb-6 bg-gray-50 p-2 rounded-lg border">
                <img
                  src={currentQ.image_url}
                  alt="Gambar Soal"
                  className="max-h-[300px] w-auto object-contain rounded"
                />
              </div>
            )}

            <div className="space-y-3">
              {(['A', 'B', 'C', 'D'] as const).map(displayLabel => {
                const originalLabel = displayToOriginal(displayLabel, currentOrder)
                const text = currentQ[`option_${originalLabel.toLowerCase()}` as 'option_a'|'option_b'|'option_c'|'option_d']
                const imageKey = `option_image_${originalLabel.toLowerCase()}` as keyof Q
                const imageUrl = currentQ[imageKey] as string | null | undefined
                const isChecked = answers[currentQ.id] === originalLabel

                return (
                  <label
                    key={displayLabel}
                    className={`block p-3 border rounded cursor-pointer transition ${isChecked ? 'bg-blue-50 border-blue-500' : 'hover:bg-gray-50'}`}
                  >
                    <div className="flex items-start">
                      <input
                        type="radio"
                        name={currentQ.id}
                        checked={isChecked}
                        onChange={() => saveAnswer(currentQ.id, displayLabel)}
                        className="mr-3 mt-1"
                      />
                      <div className="flex flex-col w-full">
                        {text && <span>{text}</span>}

                        {imageUrl && (
                          <div className="mt-2 w-full max-w-[280px] h-32 flex items-center justify-center bg-gray-50 border rounded-md overflow-hidden p-1">
                            <img
                              src={imageUrl}
                              alt={`Pilihan ${displayLabel}`}
                              className="w-full h-full object-contain"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </label>
                )
              })}
            </div>
            <div className="mt-6 flex justify-between">
              <button onClick={() => setCurrentIdx(i => Math.max(0, i - 1))} disabled={currentIdx === 0} className="bg-gray-300 px-4 py-2 rounded disabled:opacity-50 font-medium">← Sebelumnya</button>
              <button onClick={() => setCurrentIdx(i => Math.min(questions.length - 1, i + 1))} disabled={currentIdx === questions.length - 1} className="bg-blue-600 text-white px-4 py-2 rounded disabled:opacity-50 font-medium">Selanjutnya →</button>
            </div>
          </div>
        )}
      </div>

      <div className="w-full md:w-80">
        <div className="border rounded shadow-sm p-4 bg-white sticky top-6">
          <h2 className="font-bold mb-3 border-b pb-2">Navigasi Soal</h2>
          <div className="grid grid-cols-5 gap-2 mb-6">
            {questions.map((q, i) => (
              <button key={q.id} onClick={() => setCurrentIdx(i)} className={`h-10 w-full rounded font-bold text-sm transition ${currentIdx === i ? 'ring-2 ring-blue-600' : ''} ${answers[q.id] ? 'bg-green-500 text-white' : 'bg-red-500 text-white'}`}>{i + 1}</button>
            ))}
          </div>
          <button onClick={handleSubmit} disabled={isSubmitting || isAutoSubmitting} className={`w-full py-3 rounded font-bold text-white transition ${(!isTimeUp || Object.keys(answers).length < questions.length) ? 'bg-gray-400 cursor-not-allowed' : 'bg-black hover:bg-gray-800'}`}>
            {isSubmitting || isAutoSubmitting ? 'Mengirim...' : 'Kumpulkan Ujian'}
          </button>
          {!isTimeUp && <p className="text-xs text-red-600 mt-2 text-center">Minimal pengerjaan {minimumMinutes} menit. Sisa waktu tunggu: {minimumMinutes - Math.floor(timeElapsed / 60)} menit.</p>}
        </div>
      </div>
    </main>
  )
}
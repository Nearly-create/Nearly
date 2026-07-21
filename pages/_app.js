import { useState, useEffect, createContext, useContext } from 'react'
import { supabase, getProfile } from '../lib/supabase'
import { Toaster, toast } from 'react-hot-toast'
import '../styles/globals.css'

// ── AUTH CONTEXT ──────────────────────────────
const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export default function App({ Component, pageProps }) {
  const [user, setUser]       = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  const loadProfile = async (userId) => {
    try {
      const p = await getProfile(userId)
      setProfile(p)
      return p
    } catch {
      return null
    }
  }

  useEffect(() => {
    // Initialisation session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) await loadProfile(session.user.id)
      setLoading(false)
    })

    // Écoute les changements de session
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) {
        const p = await loadProfile(session.user.id)
        // Redirection selon le rôle après login
        if (event === 'SIGNED_IN' && p) {
          const routes = { client: '/client', merchant: '/merchant', driver: '/driver' }
          window.location.href = routes[p.role] || '/'
        }
      } else {
        setProfile(null)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const refreshProfile = () => user && loadProfile(user.id)

  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100vh', flexDirection:'column', gap:12, background:'#DDE0EE' }}>
      <div className="spinner" />
      <span style={{ fontSize:13, color:'#78789A' }}>Chargement…</span>
    </div>
  )

  return (
    <AuthContext.Provider value={{ user, profile, loading, refreshProfile }}>
      <Toaster
        position="top-center"
        toastOptions={{
          style: { background:'#0C0C14', color:'#fff', fontSize:13, fontWeight:600, borderRadius:100, padding:'10px 18px', boxShadow:'0 8px 24px rgba(0,0,0,.2)' },
          success: { iconTheme: { primary:'#10B981', secondary:'#fff' } },
          error:   { iconTheme: { primary:'#EF4444', secondary:'#fff' } },
        }}
      />
      <Component {...pageProps} />
    </AuthContext.Provider>
  )
}

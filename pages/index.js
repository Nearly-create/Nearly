import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { supabase } from '../lib/supabase'
import { useAuth } from './_app'
import toast from 'react-hot-toast'

const ROLES = [
  { value: 'client',   label: '🛍️ Je veux commander',    desc: 'Client — achetez chez vos commerçants locaux' },
  { value: 'merchant', label: '🏪 Je suis commerçant',    desc: 'Gérez vos produits et recevez des commandes' },
  { value: 'driver',   label: '🛵 Je veux livrer',        desc: 'Livreur — acceptez des missions à Annecy' },
]

const VEHICLES = ['🛵 Scooter électrique','🚴 Vélo','🚗 Voiture','🚐 Utilitaire']

export default function Home() {
  const router  = useRouter()
  const { user, profile } = useAuth()
  const [mode, setMode]   = useState('login') // login | register
  const [step, setStep]   = useState(1)       // register steps
  const [loading, setLoading] = useState(false)

  const [form, setForm] = useState({
    email: '', password: '', name: '', phone: '', address: '',
    role: '', shop_name: '', shop_cat: '', vehicle: VEHICLES[0],
  })

  // Redirect si déjà connecté
  useEffect(() => {
    if (user && profile) {
      const routes = { client: '/client', merchant: '/merchant', driver: '/driver' }
      router.push(routes[profile.role] || '/')
    }
  }, [user, profile])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // ── LOGIN ──
  const handleLogin = async (e) => {
    e.preventDefault()
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email: form.email, password: form.password })
    if (error) { toast.error('Email ou mot de passe incorrect'); setLoading(false) }
  }

  // ── REGISTER ──
  const handleRegister = async (e) => {
    e.preventDefault()
    if (!form.role) return toast.error('Choisissez un rôle')
    setLoading(true)
    try {
      const meta = {
        role: form.role, name: form.name,
        ...(form.role === 'merchant' && { shop_name: form.shop_name, shop_cat: form.shop_cat }),
        ...(form.role === 'driver' && { vehicle: form.vehicle }),
      }
      const { data, error } = await supabase.auth.signUp({
        email: form.email, password: form.password,
        options: { data: meta },
      })
      if (error) throw error

      // Mise à jour profil avec les infos supplémentaires
     if (data.user) {
  await new Promise(resolve => setTimeout(resolve, 2000))
  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      name: form.name,
      phone: form.phone || '',
      address: form.address || '',
      shop_name: form.shop_name || '',
      shop_cat: form.shop_cat || '',
      vehicle: form.vehicle || '',
    })
    .eq('id', data.user.id)
}
      toast.success('Compte créé ! Connectez-vous.')
      setMode('login')
    } catch (err) {
      toast.error(err.message || 'Erreur lors de la création du compte')
    } finally { setLoading(false) }
  }

  return (
    <div className="page">
      {/* Header */}
      <div className="dark-header" style={{ paddingBottom: 28 }}>
        <div className="logo" style={{ fontSize: 24, color: '#fff', display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18, position: 'relative' }}>
          <div className="logo-icon">
            <svg viewBox="0 0 24 24" width={18} height={18} fill="none">
              <path d="M12 2C8.5 2 6 4.5 6 8c0 5 6 12 6 12s6-7 6-12c0-3.5-2.5-6-6-6z" fill="#fff"/>
              <circle cx="12" cy="8" r="2.5" fill="#0EA5E9"/>
            </svg>
          </div>
          near<span className="accent">ly</span>
        </div>
        <h1 className="h1" style={{ color: '#fff', position: 'relative', lineHeight: 1.15 }}>
          Livraison locale<br/>
          <span style={{ color: '#0EA5E9' }}>à Annecy</span>
        </h1>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,.45)', marginTop: 8, position: 'relative' }}>
          Commerçants · Clients · Livreurs — une seule app.
        </p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: `1px solid var(--ink-10)`, flexShrink: 0 }}>
        {['login','register'].map(m => (
          <button key={m} onClick={() => { setMode(m); setStep(1) }} style={{
            flex: 1, padding: '14px', border: 'none', background: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer',
            color: mode === m ? 'var(--brand)' : 'var(--ink-40)',
            borderBottom: `2.5px solid ${mode === m ? 'var(--brand)' : 'transparent'}`,
            transition: 'color .15s',
          }}>
            {m === 'login' ? 'Se connecter' : 'Créer un compte'}
          </button>
        ))}
      </div>

      <div className="scroll-body">
        {/* ── LOGIN ── */}
        {mode === 'login' && (
          <form onSubmit={handleLogin} style={{ display:'flex', flexDirection:'column', gap:14 }} className="fade-up">
            <div>
              <label className="inp-label">Email</label>
              <input className="inp" type="email" placeholder="votre@email.fr" value={form.email} onChange={e => set('email', e.target.value)} required />
            </div>
            <div>
              <label className="inp-label">Mot de passe</label>
              <input className="inp" type="password" placeholder="••••••••" value={form.password} onChange={e => set('password', e.target.value)} required />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? '…' : 'Se connecter →'}
            </button>
            <p style={{ textAlign:'center', fontSize:12, color:'var(--ink-40)' }}>
              Pas encore de compte ?{' '}
              <span onClick={() => setMode('register')} style={{ color:'var(--brand)', fontWeight:700, cursor:'pointer' }}>
                Créer un compte
              </span>
            </p>
          </form>
        )}

        {/* ── REGISTER STEP 1 : Rôle ── */}
        {mode === 'register' && step === 1 && (
          <div className="fade-up" style={{ display:'flex', flexDirection:'column', gap:10 }}>
            <p style={{ fontSize:14, fontWeight:700, marginBottom:4 }}>Vous êtes…</p>
            {ROLES.map(r => (
              <div key={r.value} onClick={() => set('role', r.value)} style={{
                padding: '14px 16px', borderRadius: 14, cursor: 'pointer',
                border: `2px solid ${form.role === r.value ? 'var(--brand)' : 'var(--ink-10)'}`,
                background: form.role === r.value ? 'var(--brand-bg)' : 'var(--white)',
                transition: 'all .15s',
              }}>
                <div style={{ fontSize:15, fontWeight:700, marginBottom:2 }}>{r.label}</div>
                <div style={{ fontSize:12, color:'var(--ink-40)' }}>{r.desc}</div>
              </div>
            ))}
            <button className="btn btn-primary" disabled={!form.role} onClick={() => setStep(2)} style={{ marginTop:4 }}>
              Continuer →
            </button>
          </div>
        )}

        {/* ── REGISTER STEP 2 : Infos perso ── */}
        {mode === 'register' && step === 2 && (
          <form onSubmit={e => { e.preventDefault(); setStep(3) }} className="fade-up" style={{ display:'flex', flexDirection:'column', gap:14 }}>
            <button type="button" onClick={() => setStep(1)} style={{ background:'none', border:'none', color:'var(--brand)', fontWeight:600, fontSize:13, textAlign:'left', cursor:'pointer' }}>← Retour</button>
            <div><label className="inp-label">Prénom et nom *</label><input className="inp" placeholder="Sophie Martin" value={form.name} onChange={e => set('name', e.target.value)} required /></div>
            <div><label className="inp-label">Email *</label><input className="inp" type="email" placeholder="vous@email.fr" value={form.email} onChange={e => set('email', e.target.value)} required /></div>
            <div><label className="inp-label">Mot de passe *</label><input className="inp" type="password" placeholder="8 caractères minimum" value={form.password} onChange={e => set('password', e.target.value)} minLength={8} required /></div>
            <div><label className="inp-label">Téléphone</label><input className="inp" placeholder="06 XX XX XX XX" value={form.phone} onChange={e => set('phone', e.target.value)} /></div>
            {form.role === 'client' && (
              <div><label className="inp-label">Adresse de livraison</label><input className="inp" placeholder="12 rue Carnot, Annecy" value={form.address} onChange={e => set('address', e.target.value)} /></div>
            )}
            <button type="submit" className="btn btn-primary">Continuer →</button>
          </form>
        )}

        {/* ── REGISTER STEP 3 : Infos spécifiques au rôle ── */}
        {mode === 'register' && step === 3 && (
          <form onSubmit={handleRegister} className="fade-up" style={{ display:'flex', flexDirection:'column', gap:14 }}>
            <button type="button" onClick={() => setStep(2)} style={{ background:'none', border:'none', color:'var(--brand)', fontWeight:600, fontSize:13, textAlign:'left', cursor:'pointer' }}>← Retour</button>

            {form.role === 'merchant' && (<>
              <div><label className="inp-label">Nom de votre boutique *</label><input className="inp" placeholder="Boulangerie Chez Martin" value={form.shop_name} onChange={e => set('shop_name', e.target.value)} required /></div>
              <div>
                <label className="inp-label">Catégorie *</label>
                <select className="inp" value={form.shop_cat} onChange={e => set('shop_cat', e.target.value)} required>
                  <option value="">Choisir…</option>
                  {['🍞 Boulangerie','🌸 Fleurs / Plantes','💊 Pharmacie','📚 Librairie','⚽ Sport','📱 Électronique','👕 Mode','🐾 Animalerie','🔧 Bricolage','✦ Autre'].map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div><label className="inp-label">Adresse de la boutique *</label><input className="inp" placeholder="24 rue de la Paix, Annecy" value={form.address} onChange={e => set('address', e.target.value)} required /></div>
            </>)}

            {form.role === 'driver' && (<>
              <p style={{ fontSize:13, color:'var(--ink-40)' }}>Votre véhicule détermine les livraisons qui vous sont proposées.</p>
              <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                {VEHICLES.map(v => (
                  <div key={v} onClick={() => set('vehicle', v)} style={{
                    padding:'12px 14px', borderRadius:12, cursor:'pointer',
                    border:`2px solid ${form.vehicle === v ? 'var(--brand)' : 'var(--ink-10)'}`,
                    background: form.vehicle === v ? 'var(--brand-bg)' : 'var(--white)',
                    fontSize:14, fontWeight:600, transition:'all .15s',
                  }}>{v}</div>
                ))}
              </div>
            </>)}

            {form.role === 'client' && (
              <p style={{ fontSize:13, color:'var(--ink-40)', lineHeight:1.6 }}>Votre compte est prêt ! Cliquez pour finaliser l'inscription.</p>
            )}

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Création…' : 'Créer mon compte →'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

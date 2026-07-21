import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { supabase, signOut } from '../../lib/supabase'
import { useAuth } from '../_app'
import toast from 'react-hot-toast'

export default function DriverHome() {
  const router = useRouter()
  const { user, profile, refreshProfile } = useAuth()
  const [online, setOnline] = useState(false)
  const [missions, setMissions] = useState([])  // commandes ready
  const [myDeliveries, setMyDeliveries] = useState([])
  const [view, setView] = useState('home')
  const [selMission, setSelMission] = useState(null)
  const [loading, setLoading] = useState(true)
  const [countdown, setCountdown] = useState(null)

  useEffect(() => {
    if (!user) router.push('/')
    else if (profile && profile.role !== 'driver') router.push('/')
    else if (profile) setOnline(profile.online || false)
  }, [user, profile])

  useEffect(() => {
    if (!user) return
    fetchAll()
    subscribeNotifs()
  }, [user])

  // ── Countdown pour les missions ──
  useEffect(() => {
    if (view === 'mission' && selMission) {
      setCountdown(20)
      const timer = setInterval(() => {
        setCountdown(c => {
          if (c <= 1) {
            clearInterval(timer)
            toast('Mission expirée — pas de réponse')
            setView('home')
            return 0
          }
          return c - 1
        })
      }, 1000)
      return () => clearInterval(timer)
    }
  }, [view, selMission])

  const fetchAll = async () => {
    setLoading(true)
    const [{ data: avail }, { data: myDel }] = await Promise.all([
      supabase.from('orders').select('*, items:order_items(*), merchant:merchant_id(shop_name,shop_cat,address)').eq('status', 'ready').is('driver_id', null),
      supabase.from('orders').select('*, items:order_items(*), merchant:merchant_id(shop_name,shop_cat,address), client:client_id(name,phone,address)').eq('driver_id', user.id).order('created_at', { ascending: false }),
    ])
    setMissions(avail || [])
    setMyDeliveries(myDel || [])
    setLoading(false)
  }

  const subscribeNotifs = () => {
    const ch = supabase.channel('driver-missions')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, payload => {
        if (payload.new.status === 'ready' && !payload.new.driver_id) {
          setMissions(prev => [...prev.filter(m => m.id !== payload.new.id), payload.new])
          toast.success('📦 Nouvelle mission disponible !')
        }
        if (payload.new.driver_id === user.id) {
          setMyDeliveries(prev => prev.map(d => d.id === payload.new.id ? { ...d, ...payload.new } : d))
        }
      })
      .subscribe()
    return () => supabase.removeChannel(ch)
  }

  // ── TOGGLE ONLINE ──
  const toggleOnline = async () => {
    const newStatus = !online
    await supabase.from('profiles').update({ online: newStatus }).eq('id', user.id)
    setOnline(newStatus)
    toast(newStatus ? 'Vous êtes en ligne ✓' : 'Vous êtes hors ligne')
    if (newStatus) fetchAll()
  }

  // ── ACCEPT MISSION ──
  const acceptMission = async (order) => {
    const { error } = await supabase.from('orders').update({ driver_id: user.id, status: 'delivering' }).eq('id', order.id).is('driver_id', null)
    if (error) { toast.error("La mission a été prise par un autre livreur"); fetchAll(); setView('home'); return }
    // Notifier client
    await supabase.from('notifications').insert({ user_id: order.client_id, title: '🚴 Livreur en route !', body: `${profile?.name} prend en charge votre commande`, order_id: order.id })
    toast.success('Mission acceptée ✓')
    setSelMission({ ...order, status: 'delivering' })
    setView('deliver')
    fetchAll()
  }

  // ── CONFIRM DELIVERY ──
  const confirmDelivery = async (orderId) => {
    await supabase.from('orders').update({ status: 'delivered' }).eq('id', orderId)
    // Notifier client
    const order = myDeliveries.find(o => o.id === orderId)
    if (order) await supabase.from('notifications').insert({ user_id: order.client_id, title: '✓ Livraison effectuée !', body: `Votre commande a été livrée par ${profile?.name}`, order_id: orderId })
    toast.success('Livraison confirmée ! 💰')
    setView('home'); fetchAll()
  }

  const todayEarnings = myDeliveries.filter(o => o.status === 'delivered' && new Date(o.created_at).toDateString() === new Date().toDateString()).reduce((s, o) => s + Number(o.total) * 0.2, 0)
  const totalEarnings = myDeliveries.filter(o => o.status === 'delivered').reduce((s, o) => s + Number(o.total) * 0.2, 0)
  const activeDelivery = myDeliveries.find(o => o.status === 'delivering')

  if (loading) return <div className="page" style={{ display:'flex', alignItems:'center', justifyContent:'center' }}><div className="spinner" /></div>

  const DNav = () => (
    <div className="bnav">
      {[
        { icon:'🏠', label:'Accueil', key:'home' },
        { icon:'📍', label:'Missions', key:'missions', badge: missions.length > 0 },
        { icon:'💰', label:'Gains', key:'earnings' },
      ].map(n => (
        <div key={n.key} className={`bnav-item ${view === n.key ? 'active' : ''}`} onClick={() => setView(n.key)}>
          <span className="bnav-icon">{n.icon}</span>
          <span className="bnav-label">{n.label}</span>
          {n.badge && <div className="bnav-badge" />}
        </div>
      ))}
    </div>
  )

  // ── HOME ──
  if (view === 'home') return (
    <div className="page">
      <div className="dark-header">
        <LogoMark />
        <small className="greeting-sub">Livreur · Annecy</small>
        <strong className="greeting-name">Bonjour, {profile?.name?.split(' ')[0]} 🛵</strong>
      </div>
      <div className="scroll-body">
        {/* Active delivery alert */}
        {activeDelivery && (
          <div className="card" style={{ background:'var(--brand)', border:'none', cursor:'pointer' }} onClick={() => { setSelMission(activeDelivery); setView('deliver') }}>
            <div style={{ fontSize:11, color:'rgba(255,255,255,.6)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.06em', marginBottom:6 }}>Livraison en cours</div>
            <div style={{ fontSize:16, fontWeight:800, color:'#fff', marginBottom:4 }}>→ {activeDelivery.client?.name}</div>
            <div style={{ fontSize:12, color:'rgba(255,255,255,.7)' }}>{activeDelivery.client?.address}</div>
            <div style={{ fontSize:12, color:'rgba(255,255,255,.5)', marginTop:8 }}>Appuyer pour ouvrir la livraison →</div>
          </div>
        )}
        {/* Online toggle */}
        <div className={`online-wrap ${online ? 'on' : 'off'}`} onClick={toggleOnline}>
          <div className="online-btn">{online ? '🟢' : '⚫'}</div>
          <div style={{ fontSize:18, fontWeight:800, marginBottom:4 }}>{online ? 'En ligne' : 'Hors ligne'}</div>
          <div style={{ fontSize:12, color:'var(--ink-40)' }}>{online ? 'Appuyer pour passer hors ligne' : 'Appuyer pour recevoir des missions'}</div>
        </div>
        {/* Vehicle */}
        <div className="card" style={{ display:'flex', alignItems:'center', gap:12 }}>
          <div style={{ fontSize:28 }}>{profile?.vehicle?.split(' ')[0]}</div>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:14, fontWeight:700 }}>{profile?.vehicle || 'Véhicule non défini'}</div>
            <div style={{ fontSize:11, color:'var(--ink-40)' }}>Capacité max · 20 kg</div>
          </div>
        </div>
        {/* Stats */}
        <div className="stat-grid">
          <div className="stat-card"><div style={{ fontSize:18, marginBottom:6 }}>💰</div><div className="stat-val">{todayEarnings.toFixed(0)} €</div><div className="stat-lbl">Gains aujourd'hui</div></div>
          <div className="stat-card"><div style={{ fontSize:18, marginBottom:6 }}>📦</div><div className="stat-val">{myDeliveries.filter(o => o.status === 'delivered').length}</div><div className="stat-lbl">Livraisons total</div></div>
        </div>
        {missions.length > 0 && online && (
          <div>
            <div style={{ fontSize:15, fontWeight:800, marginBottom:10 }}>🔔 {missions.length} mission(s) disponible(s)</div>
            <button className="btn btn-primary" onClick={() => setView('missions')}>Voir les missions →</button>
          </div>
        )}
        {!online && <p style={{ fontSize:13, color:'var(--ink-40)', textAlign:'center' }}>Passez en ligne pour recevoir des missions.</p>}
        <button className="btn btn-ghost" onClick={() => { signOut(); router.push('/') }}>Se déconnecter</button>
      </div>
      <DNav />
    </div>
  )

  // ── MISSIONS ──
  if (view === 'missions') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <span className="topnav-title">Missions disponibles</span>
        <button onClick={fetchAll} style={{ background:'none', border:'none', fontSize:16, cursor:'pointer' }}>↻</button>
      </div>
      <div className="scroll-body">
        {missions.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">📍</div>
            <div className="empty-title">Aucune mission</div>
            <div className="empty-sub">Les nouvelles missions apparaissent ici dès qu'un commerçant valide une commande.</div>
            <button className="btn btn-ghost" style={{ marginTop:8, width:'auto', padding:'12px 24px' }} onClick={fetchAll}>Actualiser</button>
          </div>
        ) : missions.map(order => (
          <div key={order.id} className="card slide-in" style={{ background:'var(--ink)', border:'none' }}>
            <div style={{ display:'inline-flex', alignItems:'center', gap:6, background:'rgba(255,255,255,.1)', padding:'4px 10px', borderRadius:100, fontSize:10, fontWeight:700, color:'#fff', letterSpacing:'.06em', textTransform:'uppercase', marginBottom:14 }}>🔔 Nouvelle mission</div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8, marginBottom:16 }}>
              {[['~3 km', 'Distance'], [`${(Number(order.total) * .2).toFixed(2)} €`, 'Gain'], ['~25 min', 'Durée']].map(([v, l]) => (
                <div key={l} style={{ background:'rgba(255,255,255,.08)', borderRadius:10, padding:10, textAlign:'center' }}>
                  <div style={{ fontSize:16, fontWeight:800, color: l === 'Gain' ? '#86EFAC' : '#fff', marginBottom:2 }}>{v}</div>
                  <div style={{ fontSize:9, color:'rgba(255,255,255,.5)', fontWeight:600, textTransform:'uppercase', letterSpacing:'.04em' }}>{l}</div>
                </div>
              ))}
            </div>
            <div style={{ background:'rgba(255,255,255,.06)', borderRadius:10, padding:12, marginBottom:8 }}>
              <div style={{ fontSize:10, color:'rgba(255,255,255,.4)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', marginBottom:6 }}>Retrait chez</div>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <span style={{ fontSize:18 }}>{order.merchant?.shop_cat?.split(' ')[0]}</span>
                <div><div style={{ fontSize:13, fontWeight:700, color:'#fff' }}>{order.merchant?.shop_name}</div><div style={{ fontSize:11, color:'rgba(255,255,255,.4)' }}>{order.merchant?.address || 'Annecy centre'}</div></div>
              </div>
            </div>
            <div style={{ background:'rgba(255,255,255,.06)', borderRadius:10, padding:12, marginBottom:16 }}>
              <div style={{ fontSize:10, color:'rgba(255,255,255,.4)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', marginBottom:6 }}>Livraison</div>
              <div style={{ fontSize:13, fontWeight:700, color:'#fff', marginBottom:2 }}>Client</div>
              <div style={{ fontSize:11, color:'rgba(255,255,255,.4)' }}>{order.address}</div>
            </div>
            <div style={{ display:'flex', gap:10 }}>
              <button className="btn btn-ghost" style={{ flex:1, padding:'12px', fontSize:13 }} onClick={() => { setMissions(m => m.filter(x => x.id !== order.id)); toast('Mission ignorée') }}>Ignorer</button>
              <button className="btn btn-primary" style={{ flex:2, padding:'12px', fontSize:13 }} onClick={() => acceptMission(order)}>✓ Accepter</button>
            </div>
          </div>
        ))}
      </div>
      <DNav />
    </div>
  )

  // ── DELIVER ──
  if (view === 'deliver' && selMission) {
    const liveOrder = myDeliveries.find(o => o.id === selMission.id) || selMission
    return (
      <div className="page">
        <div className="topnav">
          <button className="topnav-back" onClick={() => setView('home')}>←</button>
          <span className="topnav-title">En cours de livraison</span>
          <span className="tag tag-brand">🚴 En route</span>
        </div>
        <div className="scroll-body">
          {/* Map */}
          <div className="map-box" style={{ height:160 }}>
            <div className="map-grid" />
            <div style={{ position:'absolute', top:'42%', left:0, right:0, height:3, background:'rgba(79,70,229,.2)' }} />
            <div style={{ position:'absolute', top:0, bottom:0, left:'40%', width:3, background:'rgba(79,70,229,.2)' }} />
            <div style={{ position:'absolute', top:30, left:'55%', fontSize:22 }}>🛵</div>
            <div style={{ position:'absolute', bottom:28, left:'30%', fontSize:20 }}>🏠</div>
            <div style={{ position:'absolute', bottom:12, left:12, background:'rgba(12,12,20,.85)', padding:'7px 14px', borderRadius:100, fontSize:13, fontWeight:800, color:'#fff' }}>🕐 ~20 min</div>
          </div>
          {/* Retrait */}
          <div className="card" style={{ background:'var(--brand-bg)', borderColor:'rgba(79,70,229,.15)' }}>
            <div style={{ fontSize:10, color:'var(--brand)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', marginBottom:8 }}>Retrait chez</div>
            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
              <span style={{ fontSize:22 }}>{liveOrder.merchant?.shop_cat?.split(' ')[0]}</span>
              <div><div style={{ fontSize:14, fontWeight:700 }}>{liveOrder.merchant?.shop_name}</div><div style={{ fontSize:11, color:'var(--ink-40)' }}>{liveOrder.merchant?.address || 'Annecy'}</div></div>
            </div>
          </div>
          {/* Client */}
          <div className="card">
            <div style={{ fontSize:10, color:'var(--ink-40)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', marginBottom:8 }}>Livraison à</div>
            <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:10 }}>
              <div style={{ width:40, height:40, borderRadius:'50%', background:'var(--brand-bg)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:18, flexShrink:0 }}>👤</div>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:14, fontWeight:700 }}>{liveOrder.client?.name || 'Client'}</div>
                <div style={{ fontSize:11, color:'var(--ink-40)' }}>{liveOrder.address}</div>
              </div>
            </div>
            {liveOrder.client?.phone && (
              <a href={`tel:${liveOrder.client.phone}`} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', borderRadius:100, background:'var(--green-bg)', fontSize:12, fontWeight:700, color:'var(--green)', textDecoration:'none' }}>📞 Appeler le client</a>
            )}
          </div>
          {/* Contenu */}
          <div className="card">
            <div style={{ fontSize:10, color:'var(--ink-40)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', marginBottom:8 }}>Contenu de la livraison</div>
            {liveOrder.items?.map(item => (
              <div key={item.id} style={{ display:'flex', justifyContent:'space-between', padding:'4px 0', fontSize:13 }}>
                <span>{item.emoji} {item.name} ×{item.qty}</span>
                <span style={{ fontWeight:700 }}>{(Number(item.price) * item.qty).toFixed(2)} €</span>
              </div>
            ))}
            <div className="divider" />
            <div style={{ display:'flex', justifyContent:'space-between', fontSize:14, fontWeight:800, marginTop:8 }}>
              <span>Votre gain</span>
              <span style={{ color:'var(--green)' }}>+{(Number(liveOrder.total) * .2).toFixed(2)} €</span>
            </div>
          </div>
          <button className="btn btn-green" onClick={() => confirmDelivery(liveOrder.id)}>✓ Livraison remise au client</button>
          <button className="btn btn-ghost" onClick={() => toast('Signalement envoyé à Nearly')}>⚠️ Signaler un problème</button>
          <div style={{ height:4 }} />
        </div>
      </div>
    )
  }

  // ── EARNINGS ──
  if (view === 'earnings') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <span className="topnav-title">Mes gains</span>
      </div>
      <div className="scroll-body">
        <div className="card" style={{ background:'var(--brand)', border:'none', textAlign:'center' }}>
          <div style={{ fontSize:11, color:'rgba(255,255,255,.6)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', marginBottom:6 }}>Total cumulé</div>
          <div style={{ fontSize:40, fontWeight:800, color:'#fff', letterSpacing:'-.03em' }}>{totalEarnings.toFixed(2)} €</div>
          <div style={{ fontSize:12, color:'rgba(255,255,255,.55)', marginTop:4 }}>
            {myDeliveries.filter(o => o.status === 'delivered').length} livraisons · Commission 20%
          </div>
        </div>
        <div className="stat-grid">
          <div className="stat-card"><div style={{ fontSize:18, marginBottom:6 }}>📅</div><div className="stat-val">{todayEarnings.toFixed(0)} €</div><div className="stat-lbl">Aujourd'hui</div></div>
          <div className="stat-card"><div style={{ fontSize:18, marginBottom:6 }}>📦</div><div className="stat-val">{myDeliveries.filter(o => o.status === 'delivered').length}</div><div className="stat-lbl">Livraisons</div></div>
        </div>
        {myDeliveries.filter(o => o.status === 'delivered').length === 0 ? (
          <div className="empty"><div className="empty-icon">💰</div><div className="empty-title">Aucune livraison</div><div className="empty-sub">Acceptez des missions pour commencer à gagner de l'argent.</div></div>
        ) : (<>
          <div style={{ fontSize:14, fontWeight:800 }}>Historique</div>
          {myDeliveries.filter(o => o.status === 'delivered').map(order => (
            <div key={order.id} className="card">
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <div>
                  <div style={{ fontSize:13, fontWeight:700 }}>{order.merchant?.shop_name} → {order.address?.split(',')[0]}</div>
                  <div style={{ fontSize:11, color:'var(--ink-40)' }}>{new Date(order.created_at).toLocaleDateString('fr-FR')} · {order.items?.length} produit(s)</div>
                </div>
                <div style={{ fontSize:15, fontWeight:800, color:'var(--green)' }}>+{(Number(order.total) * .2).toFixed(2)} €</div>
              </div>
            </div>
          ))}
        </>)}
        <div style={{ height:4 }} />
      </div>
      <DNav />
    </div>
  )

  return null
}

function LogoMark() {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14, position:'relative' }}>
      <div style={{ width:34, height:34, background:'var(--brand)', borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center' }}>
        <svg viewBox="0 0 24 24" width={18} height={18} fill="none"><path d="M12 2C8.5 2 6 4.5 6 8c0 5 6 12 6 12s6-7 6-12c0-3.5-2.5-6-6-6z" fill="#fff"/><circle cx="12" cy="8" r="2.5" fill="#0EA5E9"/></svg>
      </div>
      <span style={{ fontFamily:"'Syne',sans-serif", fontSize:22, fontWeight:800, color:'#fff', letterSpacing:'-.03em' }}>near<span style={{ color:'#0EA5E9' }}>ly</span></span>
    </div>
  )
}

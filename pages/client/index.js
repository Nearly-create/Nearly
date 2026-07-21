import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { supabase, signOut } from '../../lib/supabase'
import { useAuth } from '../_app'
import toast from 'react-hot-toast'

export default function ClientHome() {
  const router = useRouter()
  const { user, profile } = useAuth()
  const [products, setProducts] = useState([])
  const [merchants, setMerchants] = useState([])
  const [cart, setCart] = useState([])
  const [orders, setOrders] = useState([])
  const [view, setView] = useState('home') // home|search|cart|orders|profile
  const [search, setSearch] = useState('')
  const [selProduct, setSelProduct] = useState(null)
  const [selOrder, setSelOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notifCount, setNotifCount] = useState(0)

  // ── AUTH GUARD ──
  useEffect(() => {
    if (!user) router.push('/')
    else if (profile && profile.role !== 'client') router.push('/')
  }, [user, profile])

  // ── FETCH DATA ──
  useEffect(() => {
    if (!user) return
    fetchAll()
    subscribeOrders()
  }, [user])

  const fetchAll = async () => {
    setLoading(true)
    const [{ data: prods }, { data: merch }, { data: ords }] = await Promise.all([
      supabase.from('products').select('*, merchant:merchant_id(id,name,shop_name,shop_cat)').eq('available', true).gt('stock', 0).order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').eq('role', 'merchant'),
      supabase.from('orders').select('*, items:order_items(*)').eq('client_id', user.id).order('created_at', { ascending: false }),
    ])
    setProducts(prods || [])
    setMerchants(merch || [])
    setOrders(ords || [])
    setLoading(false)
  }

  const subscribeOrders = () => {
    const channel = supabase.channel('client-orders')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `client_id=eq.${user.id}` }, payload => {
        setOrders(prev => prev.map(o => o.id === payload.new.id ? { ...o, ...payload.new } : o))
        toast.success(`Commande ${payload.new.id.slice(0,8)} : ${statusLabel(payload.new.status)}`)
      })
      .subscribe()
    return () => supabase.removeChannel(channel)
  }

  const statusLabel = (s) => ({ pending:'En attente', accepted:'Acceptée ✓', preparing:'En préparation', ready:'Prête', delivering:'En route 🚴', delivered:'Livré ✓', cancelled:'Annulée' }[s] || s)
  const statusColor = (s) => ({ pending:'amber', accepted:'brand', preparing:'brand', ready:'green', delivering:'lake', delivered:'green', cancelled:'red' }[s] || 'ink')

  // ── CART ──
  const cartTotal = cart.reduce((s, i) => s + i.price * i.qty, 0)
  const cartCount = cart.reduce((s, i) => s + i.qty, 0)

  const addToCart = (product) => {
    setCart(c => {
      const ex = c.find(i => i.id === product.id)
      return ex ? c.map(i => i.id === product.id ? { ...i, qty: i.qty + 1 } : i) : [...c, { ...product, qty: 1 }]
    })
    toast.success('Ajouté au panier')
  }

  const updateQty = (id, delta) => {
    setCart(c => c.map(i => i.id === id ? { ...i, qty: Math.max(0, i.qty + delta) } : i).filter(i => i.qty > 0))
  }

  // ── PLACE ORDER ──
  const placeOrder = async () => {
    if (cart.length === 0) return
    const merchantId = cart[0].merchant_id
    try {
      const { data: order, error } = await supabase.from('orders').insert({
        client_id: user.id, merchant_id: merchantId,
        total: cartTotal, delivery_fee: 0,
        address: profile?.address || 'Annecy',
        status: 'pending', delivery_type: 'standard',
      }).select().single()
      if (error) throw error

      await supabase.from('order_items').insert(
        cart.map(i => ({ order_id: order.id, product_id: i.id, name: i.name, emoji: i.emoji, price: i.price, qty: i.qty }))
      )

      // Notif commerçant
      await supabase.from('notifications').insert({
        user_id: merchantId,
        title: '🛍️ Nouvelle commande',
        body: `${profile?.name} vient de commander ${cart.map(i => i.name).join(', ')}`,
        order_id: order.id,
      })

      setCart([])
      toast.success('Commande envoyée !')
      await fetchAll()
      setView('orders')
    } catch (err) {
      toast.error(err.message || 'Erreur lors de la commande')
    }
  }

  const filtered = products.filter(p =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.category.toLowerCase().includes(search.toLowerCase()) ||
    p.merchant?.shop_name?.toLowerCase().includes(search.toLowerCase())
  )

  if (loading) return <Loading />

  const BNav = () => (
    <div className="bnav">
      {[
        { icon:'🏠', label:'Accueil', key:'home' },
        { icon:'🔍', label:'Explorer', key:'search' },
        { icon:'🛒', label:'Panier', key:'cart', badge: cartCount > 0 },
        { icon:'📦', label:'Commandes', key:'orders' },
        { icon:'👤', label:'Profil', key:'profile' },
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
        <small className="greeting-sub">📍 Annecy centre</small>
        <strong className="greeting-name">Bonjour, {profile?.name?.split(' ')[0]} 👋</strong>
      </div>
      <div className="scroll-body">
        {/* Search */}
        <div className="search-bar" onClick={() => setView('search')}>
          <span>🔍</span>
          <input placeholder="Chercher un produit, un commerce…" readOnly />
          <div style={{ width:26, height:26, background:'var(--brand)', borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, color:'#fff', flexShrink:0 }}>⚙</div>
        </div>
        {/* Promo */}
        <div style={{ background:'var(--ink)', borderRadius:18, padding:18, position:'relative', overflow:'hidden' }}>
          <div style={{ position:'absolute', right:16, top:'50%', transform:'translateY(-50%)', fontSize:60, opacity:.07 }}>⚡</div>
          <div style={{ fontSize:9, fontWeight:700, letterSpacing:'.12em', textTransform:'uppercase', color:'rgba(255,255,255,.35)', marginBottom:4 }}>Offre de lancement</div>
          <div style={{ fontSize:16, fontWeight:800, color:'#fff', lineHeight:1.3, marginBottom:10 }}>Livraison offerte<br/>sur votre 1ère commande</div>
        </div>
        {/* Commerces */}
        <div>
          <div className="sec-head"><h3>Commerces proches</h3><a onClick={() => setView('search')}>Tout voir</a></div>
          {merchants.length === 0 ? (
            <p style={{ fontSize:13, color:'var(--ink-40)', textAlign:'center', padding:16 }}>Aucun commerce disponible pour l'instant</p>
          ) : merchants.slice(0,3).map(m => (
            <div key={m.id} className="card clickable" style={{ display:'flex', alignItems:'center', gap:12, marginBottom:8 }} onClick={() => setView('search')}>
              <div style={{ width:46, height:46, borderRadius:12, background:'var(--brand-bg)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, flexShrink:0 }}>
                {m.shop_cat?.split(' ')[0]}
              </div>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:14, fontWeight:700, marginBottom:2 }}>{m.shop_name}</div>
                <div style={{ fontSize:11, color:'var(--ink-40)' }}>{products.filter(p => p.merchant_id === m.id).length} produits</div>
              </div>
              <span className="tag tag-green">● Ouvert</span>
            </div>
          ))}
        </div>
        {/* Produits */}
        <div>
          <div className="sec-head"><h3>Produits du moment</h3></div>
          {products.slice(0,5).map(p => (
            <ProductCard key={p.id} p={p} onAdd={() => addToCart(p)} onClick={() => { setSelProduct(p); setView('product') }} />
          ))}
        </div>
      </div>
      <BNav />
    </div>
  )

  // ── SEARCH ──
  if (view === 'search') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <div className="search-bar" style={{ flex:1, margin:0 }}>
          <span>🔍</span>
          <input autoFocus placeholder="Produit, catégorie…" value={search} onChange={e => setSearch(e.target.value)} />
          {search && <span onClick={() => setSearch('')} style={{ cursor:'pointer', fontSize:12, color:'var(--ink-40)' }}>✕</span>}
        </div>
      </div>
      <div className="scroll-body">
        {!search && (
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {['Boulangerie','Fleurs','Pharmacie','Livres','Sport'].map(cat => (
              <span key={cat} onClick={() => setSearch(cat)} style={{ padding:'7px 14px', borderRadius:100, background:'var(--brand-bg)', color:'var(--brand)', fontSize:12, fontWeight:700, cursor:'pointer' }}>{cat}</span>
            ))}
          </div>
        )}
        {filtered.length === 0 && search && (
          <div className="empty"><div className="empty-icon">🔍</div><div className="empty-title">Aucun résultat</div><div className="empty-sub">Essayez un autre terme</div></div>
        )}
        {filtered.map(p => (
          <ProductCard key={p.id} p={p} onAdd={() => addToCart(p)} onClick={() => { setSelProduct(p); setView('product') }} />
        ))}
      </div>
      <BNav />
    </div>
  )

  // ── PRODUCT ──
  if (view === 'product' && selProduct) return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <span className="topnav-title">{selProduct.name}</span>
      </div>
      <div className="scroll-body">
        <div style={{ height:160, borderRadius:18, background:'var(--brand-bg)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:72 }}>{selProduct.emoji}</div>
        <div>
          <div style={{ fontSize:20, fontWeight:800, letterSpacing:'-.02em', marginBottom:4 }}>{selProduct.name}</div>
          <div style={{ fontSize:12, color:'var(--brand)', fontWeight:600, marginBottom:8 }}>🏪 {selProduct.merchant?.shop_name}</div>
          <p style={{ fontSize:13, color:'var(--ink-40)', lineHeight:1.7, marginBottom:14 }}>{selProduct.description || 'Produit de qualité, disponible en livraison rapide à Annecy.'}</p>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
            <span style={{ fontSize:28, fontWeight:800, letterSpacing:'-.02em' }}>{Number(selProduct.price).toFixed(2)} €</span>
            <span className={`tag tag-${selProduct.stock > 5 ? 'green' : selProduct.stock > 0 ? 'amber' : 'red'}`}>
              {selProduct.stock > 0 ? `${selProduct.stock} en stock` : 'Rupture'}
            </span>
          </div>
        </div>
        <button className="btn btn-primary" onClick={() => { addToCart(selProduct); setView('cart') }} disabled={selProduct.stock === 0}>
          {selProduct.stock > 0 ? `Ajouter au panier · ${Number(selProduct.price).toFixed(2)} €` : 'Indisponible'}
        </button>
      </div>
    </div>
  )

  // ── CART ──
  if (view === 'cart') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <span className="topnav-title">Mon panier</span>
        {cartCount > 0 && <span className="tag tag-brand">{cartCount}</span>}
      </div>
      <div className="scroll-body">
        {cart.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">🛒</div>
            <div className="empty-title">Panier vide</div>
            <div className="empty-sub">Ajoutez des produits depuis les commerces près de chez vous.</div>
            <button className="btn btn-primary" style={{ marginTop:8, width:'auto', padding:'12px 24px' }} onClick={() => setView('home')}>Découvrir les commerces</button>
          </div>
        ) : (<>
          {cart.map(item => (
            <div key={item.id} className="card" style={{ display:'flex', alignItems:'center', gap:12 }}>
              <div style={{ width:48, height:48, borderRadius:12, background:'var(--brand-bg)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, flexShrink:0 }}>{item.emoji}</div>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:13, fontWeight:700, marginBottom:2 }}>{item.name}</div>
                <div style={{ fontSize:14, fontWeight:800 }}>{(item.price * item.qty).toFixed(2)} €</div>
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <button onClick={() => updateQty(item.id, -1)} style={{ width:28, height:28, borderRadius:'50%', border:'1.5px solid var(--ink-10)', background:'var(--white)', cursor:'pointer', fontSize:14 }}>−</button>
                <span style={{ fontSize:14, fontWeight:800, minWidth:18, textAlign:'center' }}>{item.qty}</span>
                <button onClick={() => updateQty(item.id, 1)} style={{ width:28, height:28, borderRadius:'50%', border:'none', background:'var(--brand)', color:'#fff', cursor:'pointer', fontSize:14 }}>+</button>
              </div>
            </div>
          ))}
          <div style={{ background:'var(--surface)', borderRadius:14, padding:14 }}>
            <div style={{ display:'flex', justifyContent:'space-between', padding:'5px 0', fontSize:13, color:'var(--ink-40)' }}><span>Sous-total</span><span style={{ color:'var(--ink)', fontWeight:600 }}>{cartTotal.toFixed(2)} €</span></div>
            <div style={{ display:'flex', justifyContent:'space-between', padding:'5px 0', fontSize:13, color:'var(--ink-40)' }}><span>Livraison</span><span style={{ color:'var(--green)', fontWeight:600 }}>Offerte 🎉</span></div>
            <div className="divider" />
            <div style={{ display:'flex', justifyContent:'space-between', padding:'10px 0 4px', fontSize:16, fontWeight:800 }}><span>Total</span><span style={{ color:'var(--brand)' }}>{cartTotal.toFixed(2)} €</span></div>
          </div>
          <button className="btn btn-primary" onClick={placeOrder}>Commander maintenant →</button>
          {!profile?.address && <p style={{ fontSize:12, color:'var(--amber)', textAlign:'center' }}>💡 Ajoutez votre adresse dans Profil pour la livraison</p>}
        </>)}
      </div>
      <BNav />
    </div>
  )

  // ── ORDERS ──
  if (view === 'orders') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <span className="topnav-title">Mes commandes</span>
        <button onClick={fetchAll} style={{ background:'none', border:'none', fontSize:16, cursor:'pointer' }}>↻</button>
      </div>
      <div className="scroll-body">
        {orders.length === 0 ? (
          <div className="empty"><div className="empty-icon">📦</div><div className="empty-title">Aucune commande</div><div className="empty-sub">Vos commandes apparaîtront ici.</div></div>
        ) : orders.map(order => {
          const [label, color] = [statusLabel(order.status), statusColor(order.status)]
          const statusPct = { pending:20, accepted:35, preparing:55, ready:70, delivering:85, delivered:100, cancelled:0 }[order.status] || 0
          return (
            <div key={order.id} className="card clickable" onClick={() => { setSelOrder(order); setView('tracking') }}>
              <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:10 }}>
                <div style={{ fontSize:24, flexShrink:0 }}>{order.items?.[0]?.emoji || '📦'}</div>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:10, color:'var(--ink-40)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.04em', marginBottom:2 }}>
                    {order.id.slice(0,8).toUpperCase()} · {new Date(order.created_at).toLocaleDateString('fr-FR')}
                  </div>
                  <div style={{ fontSize:14, fontWeight:700 }}>{order.items?.map(i => i.name).join(', ') || 'Commande'}</div>
                </div>
                <span className={`tag tag-${color}`}>{label}</span>
              </div>
              {order.status !== 'delivered' && order.status !== 'cancelled' && (
                <div>
                  <div className="pbar"><div className="pfill" style={{ width:`${statusPct}%`, background:'var(--brand)' }} /></div>
                </div>
              )}
              <div style={{ fontSize:13, fontWeight:800, color:'var(--brand)', marginTop:8 }}>{Number(order.total).toFixed(2)} €</div>
            </div>
          )
        })}
      </div>
      <BNav />
    </div>
  )

  // ── TRACKING ──
  if (view === 'tracking' && selOrder) {
    const steps = [
      { key:'pending',    label:'Commande confirmée' },
      { key:'accepted',   label:'Commerce a accepté' },
      { key:'preparing',  label:'Préparation en cours' },
      { key:'ready',      label:'Prête pour le livreur' },
      { key:'delivering', label:'Livreur en route 🚴' },
      { key:'delivered',  label:'Livré ✓' },
    ]
    const stepIdx = steps.findIndex(s => s.key === selOrder.status)
    const liveOrder = orders.find(o => o.id === selOrder.id) || selOrder

    return (
      <div className="page">
        <div className="topnav">
          <button className="topnav-back" onClick={() => setView('orders')}>←</button>
          <span className="topnav-title">Suivi</span>
          <span className={`tag tag-${statusColor(liveOrder.status)}`}>{statusLabel(liveOrder.status)}</span>
        </div>
        <div className="scroll-body">
          <div className="map-box" style={{ height:160 }}>
            <div className="map-grid" />
            <div style={{ position:'absolute', top:'42%', left:0, right:0, height:3, background:'rgba(79,70,229,.2)' }} />
            <div style={{ position:'absolute', top:0, bottom:0, left:'40%', width:3, background:'rgba(79,70,229,.2)' }} />
            {liveOrder.status === 'delivering' && <div style={{ position:'absolute', top:40, left:'55%', fontSize:24 }}>🛵</div>}
            <div style={{ position:'absolute', bottom:24, left:44, width:14, height:14, borderRadius:'50%', background:'var(--brand)', boxShadow:'0 0 0 5px rgba(79,70,229,.2)' }} />
            <div style={{ position:'absolute', bottom:12, left:12, background:'rgba(12,12,20,.85)', padding:'7px 14px', borderRadius:100, fontSize:13, fontWeight:800, color:'#fff' }}>
              {liveOrder.status === 'delivering' ? '🕐 ~20 min' : liveOrder.status === 'delivered' ? '✓ Livré' : '⏳ En attente…'}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize:22, fontWeight:800, letterSpacing:'-.02em', marginBottom:2 }}>{statusLabel(liveOrder.status)}</div>
            <div style={{ fontSize:12, color:'var(--ink-40)', marginBottom:14 }}>{liveOrder.id.slice(0,8).toUpperCase()}</div>
            <div className="steps">
              {steps.map((s, i) => (
                <div key={s.key} className="step-row">
                  <div className={`step-dot ${i < stepIdx ? 'done' : i === stepIdx ? 'now' : 'todo'}`} />
                  <span className={`step-txt ${i < stepIdx ? 'done' : i === stepIdx ? 'now' : 'todo'}`}>{s.label}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize:10, color:'var(--ink-40)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.1em', marginBottom:10 }}>Votre commande</div>
            {selOrder.items?.map(item => (
              <div key={item.id} style={{ display:'flex', justifyContent:'space-between', padding:'5px 0', fontSize:13 }}>
                <span>{item.emoji} {item.name} ×{item.qty}</span>
                <span style={{ fontWeight:700 }}>{(Number(item.price) * item.qty).toFixed(2)} €</span>
              </div>
            ))}
            <div className="divider" />
            <div style={{ display:'flex', justifyContent:'space-between', fontSize:15, fontWeight:800, marginTop:8 }}>
              <span>Total</span><span style={{ color:'var(--brand)' }}>{Number(selOrder.total).toFixed(2)} €</span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ── PROFILE ──
  if (view === 'profile') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <span className="topnav-title">Mon profil</span>
      </div>
      <div className="scroll-body">
        <div style={{ textAlign:'center', padding:'20px 0' }}>
          <div style={{ width:72, height:72, borderRadius:'50%', background:`linear-gradient(135deg, var(--brand), var(--lake))`, display:'flex', alignItems:'center', justifyContent:'center', fontSize:30, margin:'0 auto 12px' }}>👤</div>
          <div style={{ fontSize:20, fontWeight:800, marginBottom:4 }}>{profile?.name}</div>
          <div style={{ fontSize:13, color:'var(--ink-40)' }}>{user?.email}</div>
        </div>
        <div className="card">
          {[['Téléphone', profile?.phone || 'Non renseigné'], ['Adresse', profile?.address || 'Non renseignée'], ['Commandes', `${orders.length} commande${orders.length > 1 ? 's' : ''}`]].map(([k, v]) => (
            <div key={k}>
              <div style={{ padding:'10px 0' }}>
                <div style={{ fontSize:10, color:'var(--ink-40)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.06em', marginBottom:3 }}>{k}</div>
                <div style={{ fontSize:14, fontWeight:600 }}>{v}</div>
              </div>
              <div className="divider" />
            </div>
          ))}
        </div>
        <button className="btn btn-ghost" onClick={() => { signOut(); router.push('/') }}>Se déconnecter</button>
      </div>
      <BNav />
    </div>
  )

  return null
}

function ProductCard({ p, onAdd, onClick }) {
  return (
    <div className="card clickable" style={{ display:'flex', alignItems:'center', gap:12, marginBottom:8 }} onClick={onClick}>
      <div style={{ width:50, height:50, borderRadius:12, background:'var(--brand-bg)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, flexShrink:0 }}>{p.emoji}</div>
      <div style={{ flex:1 }}>
        <div style={{ fontSize:14, fontWeight:700, marginBottom:2 }}>{p.name}</div>
        <div style={{ fontSize:11, color:'var(--ink-40)', marginBottom:6 }}>{p.merchant?.shop_name} · {p.category}</div>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <div style={{ fontSize:16, fontWeight:800 }}>{Number(p.price).toFixed(2)} €</div>
          <button onClick={e => { e.stopPropagation(); onAdd() }} style={{ width:30, height:30, borderRadius:'50%', background:'var(--brand)', border:'none', cursor:'pointer', fontSize:18, color:'#fff', display:'flex', alignItems:'center', justifyContent:'center' }}>+</button>
        </div>
      </div>
    </div>
  )
}

function LogoMark() {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14, position:'relative' }}>
      <div style={{ width:34, height:34, background:'var(--brand)', borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center' }}>
        <svg viewBox="0 0 24 24" width={18} height={18} fill="none">
          <path d="M12 2C8.5 2 6 4.5 6 8c0 5 6 12 6 12s6-7 6-12c0-3.5-2.5-6-6-6z" fill="#fff"/>
          <circle cx="12" cy="8" r="2.5" fill="#0EA5E9"/>
        </svg>
      </div>
      <span style={{ fontFamily:"'Syne',sans-serif", fontSize:22, fontWeight:800, color:'#fff', letterSpacing:'-.03em' }}>near<span style={{ color:'#0EA5E9' }}>ly</span></span>
    </div>
  )
}

function Loading() {
  return (
    <div className="page" style={{ alignItems:'center', justifyContent:'center' }}>
      <div className="spinner" />
    </div>
  )
}

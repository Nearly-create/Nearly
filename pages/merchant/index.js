import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { supabase, signOut } from '../../lib/supabase'
import { useAuth } from '../_app'
import toast from 'react-hot-toast'

const CATEGORIES = ['🍞 Boulangerie','🌸 Fleurs / Plantes','💊 Pharmacie','📚 Librairie','⚽ Sport','📱 Électronique','👕 Mode','🐾 Animalerie','🔧 Bricolage','✦ Autre']
const EMOJIS     = ['🍞','🥐','🎂','🌸','💊','📚','⚽','📱','👕','🐾','🔧','📦','🍕','☕','🌿','🎁']

export default function MerchantDashboard() {
  const router = useRouter()
  const { user, profile } = useAuth()
  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [view, setView] = useState('home')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [newProduct, setNewProduct] = useState({ name:'', description:'', price:'', stock:'', category:CATEGORIES[0], emoji:'📦', available:true, weight_g:'' })

  useEffect(() => {
    if (!user) router.push('/')
    else if (profile && profile.role !== 'merchant') router.push('/')
  }, [user, profile])

  useEffect(() => {
    if (!user) return
    fetchAll()
    subscribeOrders()
  }, [user])

  const fetchAll = async () => {
    setLoading(true)
    const [{ data: prods }, { data: ords }] = await Promise.all([
      supabase.from('products').select('*').eq('merchant_id', user.id).order('created_at', { ascending: false }),
      supabase.from('orders').select('*, items:order_items(*)').eq('merchant_id', user.id).order('created_at', { ascending: false }),
    ])
    setProducts(prods || [])
    setOrders(ords || [])
    setLoading(false)
  }

  const subscribeOrders = () => {
    const ch = supabase.channel('merchant-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `merchant_id=eq.${user.id}` }, payload => {
        if (payload.eventType === 'INSERT') {
          setOrders(prev => [payload.new, ...prev])
          toast.success('🛍️ Nouvelle commande reçue !')
        } else if (payload.eventType === 'UPDATE') {
          setOrders(prev => prev.map(o => o.id === payload.new.id ? { ...o, ...payload.new } : o))
        }
      })
      .subscribe()
    return () => supabase.removeChannel(ch)
  }

  const statusLabel = (s) => ({ pending:'En attente', accepted:'Acceptée', preparing:'En préparation', ready:'Prête', delivering:'En livraison', delivered:'Livrée', cancelled:'Annulée' }[s] || s)
  const statusColor = (s) => ({ pending:'amber', accepted:'brand', preparing:'brand', ready:'green', delivering:'lake', delivered:'green', cancelled:'red' }[s] || 'ink')

  // ── ORDER ACTIONS ──
  const acceptOrder = async (id) => {
    const { error } = await supabase.from('orders').update({ status: 'accepted' }).eq('id', id)
    if (!error) { toast.success('Commande acceptée ✓'); fetchAll() }
    else toast.error('Erreur')
  }

  const markPreparing = async (id) => {
    await supabase.from('orders').update({ status: 'preparing' }).eq('id', id)
    toast.success('En préparation…'); fetchAll()
  }

  const markReady = async (id) => {
    const { data: order } = await supabase.from('orders').update({ status: 'ready' }).eq('id', id).select('*, items:order_items(*)').single()
    // Notif livreurs disponibles
    const { data: drivers } = await supabase.from('profiles').select('id').eq('role', 'driver').eq('online', true)
    if (drivers?.length) {
      await supabase.from('notifications').insert(
        drivers.map(d => ({ user_id: d.id, title: '📦 Mission disponible', body: `Commande prête chez ${profile?.shop_name}`, order_id: id }))
      )
    }
    toast.success('Commande prête — livreurs notifiés ✓'); fetchAll()
  }

  const cancelOrder = async (id) => {
    await supabase.from('orders').update({ status: 'cancelled' }).eq('id', id)
    toast('Commande annulée'); fetchAll()
  }

  // ── PRODUCT ACTIONS ──
  const saveProduct = async (e) => {
    e.preventDefault()
    if (!newProduct.name || !newProduct.price || !newProduct.stock) return toast.error('Remplissez les champs obligatoires')
    setSaving(true)
    const { error } = await supabase.from('products').insert({
      merchant_id: user.id,
      name: newProduct.name,
      description: newProduct.description,
      price: parseFloat(newProduct.price),
      stock: parseInt(newProduct.stock),
      category: newProduct.category,
      emoji: newProduct.emoji,
      available: newProduct.available,
      weight_g: parseInt(newProduct.weight_g) || 0,
    })
    setSaving(false)
    if (error) toast.error(error.message)
    else { toast.success('Produit publié ✓'); setNewProduct({ name:'', description:'', price:'', stock:'', category:CATEGORIES[0], emoji:'📦', available:true, weight_g:'' }); setView('catalog'); fetchAll() }
  }

  const toggleProduct = async (id, available) => {
    await supabase.from('products').update({ available: !available }).eq('id', id)
    setProducts(ps => ps.map(p => p.id === id ? { ...p, available: !available } : p))
  }

  const updateStock = async (id, delta) => {
    const p = products.find(x => x.id === id)
    if (!p) return
    const newStock = Math.max(0, p.stock + delta)
    await supabase.from('products').update({ stock: newStock, available: newStock > 0 }).eq('id', id)
    setProducts(ps => ps.map(x => x.id === id ? { ...x, stock: newStock, available: newStock > 0 } : x))
  }

  const deleteProduct = async (id) => {
    if (!confirm('Supprimer ce produit ?')) return
    await supabase.from('products').delete().eq('id', id)
    setProducts(ps => ps.filter(p => p.id !== id)); toast('Produit supprimé')
  }

  // ── STATS ──
  const today = new Date().toDateString()
  const todayOrders = orders.filter(o => new Date(o.created_at).toDateString() === today)
  const todayRevenue = todayOrders.reduce((s, o) => s + Number(o.total), 0)
  const pendingCount = orders.filter(o => o.status === 'pending').length
  const ruptures = products.filter(p => p.stock === 0).length

  if (loading) return <div className="page" style={{ alignItems:'center', justifyContent:'center', display:'flex' }}><div className="spinner" /></div>

  const MNav = () => (
    <div className="bnav">
      {[
        { icon:'📊', label:'Dashboard', key:'home' },
        { icon:'📦', label:'Commandes', key:'orders', badge: pendingCount > 0 },
        { icon:'📋', label:'Catalogue', key:'catalog' },
        { icon:'➕', label:'Ajouter', key:'add' },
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
        <small className="greeting-sub">{profile?.shop_name}</small>
        <strong className="greeting-name">Bonjour, {profile?.name?.split(' ')[0]} 👋</strong>
      </div>
      <div className="scroll-body">
        <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          <span className="tag tag-green">● Boutique en ligne</span>
          {pendingCount > 0 && <span className="tag tag-red" style={{ cursor:'pointer' }} onClick={() => setView('orders')}>🔔 {pendingCount} nouvelle(s)</span>}
          {ruptures > 0 && <span className="tag tag-amber">⚠️ {ruptures} rupture(s)</span>}
        </div>
        {/* Stats */}
        <div className="stat-grid">
          <div className="stat-card featured">
            <div className="stat-val">{todayRevenue.toFixed(0)} €</div>
            <div className="stat-lbl">Chiffre d'affaires aujourd'hui</div>
          </div>
          <div className="stat-card"><div style={{ fontSize:18, marginBottom:6 }}>📦</div><div className="stat-val">{todayOrders.length}</div><div className="stat-lbl">Commandes</div></div>
          <div className="stat-card"><div style={{ fontSize:18, marginBottom:6 }}>📋</div><div className="stat-val">{products.filter(p => p.available).length}</div><div className="stat-lbl">Produits actifs</div></div>
          <div className="stat-card"><div style={{ fontSize:18, marginBottom:6 }}>⭐</div><div className="stat-val">{orders.length}</div><div className="stat-lbl">Total commandes</div></div>
        </div>
        {/* Commandes actives */}
        <div>
          <div className="sec-head"><h3>En cours</h3><a onClick={() => setView('orders')}>Tout voir</a></div>
          {orders.filter(o => !['delivered','cancelled'].includes(o.status)).length === 0 ? (
            <p style={{ fontSize:13, color:'var(--ink-40)', textAlign:'center', padding:16 }}>Aucune commande en cours</p>
          ) : orders.filter(o => !['delivered','cancelled'].includes(o.status)).slice(0,3).map(o => (
            <OrderCard key={o.id} order={o} statusLabel={statusLabel} statusColor={statusColor}
              onAccept={() => acceptOrder(o.id)} onPreparing={() => markPreparing(o.id)}
              onReady={() => markReady(o.id)} onCancel={() => cancelOrder(o.id)} />
          ))}
        </div>
        <button className="btn btn-ghost" style={{ marginTop:4 }} onClick={() => { signOut(); router.push('/') }}>Se déconnecter</button>
      </div>
      <MNav />
    </div>
  )

  // ── ORDERS ──
  if (view === 'orders') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <span className="topnav-title">Commandes</span>
        <button onClick={fetchAll} style={{ background:'none', border:'none', fontSize:16, cursor:'pointer' }}>↻</button>
      </div>
      <div className="scroll-body">
        {orders.length === 0 ? (
          <div className="empty"><div className="empty-icon">📦</div><div className="empty-title">Aucune commande</div><div className="empty-sub">Les commandes de vos clients apparaîtront ici en temps réel.</div></div>
        ) : orders.map(o => (
          <OrderCard key={o.id} order={o} statusLabel={statusLabel} statusColor={statusColor}
            onAccept={() => acceptOrder(o.id)} onPreparing={() => markPreparing(o.id)}
            onReady={() => markReady(o.id)} onCancel={() => cancelOrder(o.id)} />
        ))}
      </div>
      <MNav />
    </div>
  )

  // ── CATALOG ──
  if (view === 'catalog') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('home')}>←</button>
        <span className="topnav-title">Catalogue</span>
        <button className="btn btn-primary btn-sm" style={{ width:'auto' }} onClick={() => setView('add')}>+ Ajouter</button>
      </div>
      <div className="scroll-body">
        {ruptures > 0 && <div className="card" style={{ background:'var(--red-bg)', borderColor:'rgba(239,68,68,.2)' }}><span className="tag tag-red">⚠️ {ruptures} produit(s) en rupture</span></div>}
        {products.length === 0 ? (
          <div className="empty"><div className="empty-icon">📋</div><div className="empty-title">Aucun produit</div><div className="empty-sub">Ajoutez vos premiers produits pour apparaître sur nearly.</div><button className="btn btn-primary" style={{ marginTop:8, width:'auto', padding:'12px 24px' }} onClick={() => setView('add')}>Ajouter un produit</button></div>
        ) : products.map(p => (
          <div key={p.id} className="card" style={{ marginBottom:2 }}>
            <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:10 }}>
              <div style={{ width:46, height:46, borderRadius:12, background: p.stock === 0 ? 'var(--red-bg)' : 'var(--brand-bg)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, flexShrink:0 }}>{p.emoji}</div>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:14, fontWeight:700, marginBottom:2 }}>{p.name}</div>
                <div style={{ fontSize:12, color: p.stock === 0 ? 'var(--red)' : 'var(--ink-40)', fontWeight:600 }}>
                  {p.stock === 0 ? '⚠️ Rupture' : p.stock < 5 ? `⚡ ${p.stock} restants` : `${p.stock} en stock`} · {Number(p.price).toFixed(2)} €
                </div>
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <button onClick={() => updateStock(p.id, -1)} style={{ width:28, height:28, borderRadius:'50%', border:'1.5px solid var(--ink-10)', background:'var(--white)', cursor:'pointer', fontSize:14 }}>−</button>
                <button onClick={() => updateStock(p.id, 1)} style={{ width:28, height:28, borderRadius:'50%', border:'none', background:'var(--brand)', color:'#fff', cursor:'pointer', fontSize:14 }}>+</button>
              </div>
            </div>
            <div className="pbar"><div className="pfill" style={{ width:`${Math.min(100, (p.stock/30)*100)}%`, background: p.stock === 0 ? 'var(--red)' : p.stock < 5 ? 'var(--amber)' : 'var(--brand)' }} /></div>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginTop:10 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <span style={{ fontSize:12, color:'var(--ink-40)' }}>Visible</span>
                <button onClick={() => toggleProduct(p.id, p.available)} style={{ width:40, height:22, borderRadius:100, background: p.available ? 'var(--green)' : 'var(--ink-10)', border:'none', cursor:'pointer', position:'relative', transition:'background .2s' }}>
                  <div style={{ position:'absolute', width:16, height:16, background:'#fff', borderRadius:'50%', top:3, left: p.available ? 21 : 3, transition:'left .2s' }} />
                </button>
              </div>
              <button onClick={() => deleteProduct(p.id)} style={{ background:'none', border:'none', cursor:'pointer', fontSize:12, color:'var(--ink-40)' }}>🗑 Supprimer</button>
            </div>
          </div>
        ))}
      </div>
      <MNav />
    </div>
  )

  // ── ADD PRODUCT ──
  if (view === 'add') return (
    <div className="page">
      <div className="topnav">
        <button className="topnav-back" onClick={() => setView('catalog')}>←</button>
        <span className="topnav-title">Nouveau produit</span>
      </div>
      <form onSubmit={saveProduct} className="scroll-body">
        {/* Emoji picker */}
        <div>
          <label className="inp-label">Icône du produit</label>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginTop:6 }}>
            {EMOJIS.map(e => (
              <div key={e} onClick={() => setNewProduct(p => ({ ...p, emoji: e }))} style={{ width:40, height:40, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', fontSize:20, cursor:'pointer', background: newProduct.emoji === e ? 'var(--brand-bg)' : 'var(--surface)', border:`2px solid ${newProduct.emoji === e ? 'var(--brand)' : 'transparent'}`, transition:'all .15s' }}>{e}</div>
            ))}
          </div>
        </div>
        <div><label className="inp-label">Nom du produit *</label><input className="inp" placeholder="Ex : Baguette tradition" value={newProduct.name} onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))} required /></div>
        <div><label className="inp-label">Description</label><textarea className="inp" rows={3} placeholder="Décrivez votre produit…" value={newProduct.description} onChange={e => setNewProduct(p => ({ ...p, description: e.target.value }))} style={{ resize:'none' }} /></div>
        <div style={{ display:'flex', gap:10 }}>
          <div style={{ flex:1 }}><label className="inp-label">Prix (€) *</label><input className="inp" type="number" step="0.01" min="0" placeholder="1.40" value={newProduct.price} onChange={e => setNewProduct(p => ({ ...p, price: e.target.value }))} required /></div>
          <div style={{ flex:1 }}><label className="inp-label">Stock *</label><input className="inp" type="number" min="0" placeholder="20" value={newProduct.stock} onChange={e => setNewProduct(p => ({ ...p, stock: e.target.value }))} required /></div>
        </div>
        <div style={{ display:'flex', gap:10 }}>
          <div style={{ flex:1 }}>
            <label className="inp-label">Catégorie</label>
            <select className="inp" value={newProduct.category} onChange={e => setNewProduct(p => ({ ...p, category: e.target.value }))}>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div style={{ flex:1 }}><label className="inp-label">Poids (g)</label><input className="inp" type="number" min="0" placeholder="280" value={newProduct.weight_g} onChange={e => setNewProduct(p => ({ ...p, weight_g: e.target.value }))} /></div>
        </div>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'4px 0' }}>
          <div><div style={{ fontSize:14, fontWeight:600 }}>Disponible immédiatement</div><div style={{ fontSize:11, color:'var(--ink-40)', marginTop:2 }}>Visible par les clients dès la publication</div></div>
          <button type="button" onClick={() => setNewProduct(p => ({ ...p, available: !p.available }))} style={{ width:44, height:26, borderRadius:100, background: newProduct.available ? 'var(--green)' : 'var(--ink-10)', border:'none', cursor:'pointer', position:'relative', transition:'background .2s' }}>
            <div style={{ position:'absolute', width:20, height:20, background:'#fff', borderRadius:'50%', top:3, left: newProduct.available ? 21 : 3, transition:'left .2s' }} />
          </button>
        </div>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Publication…' : 'Publier le produit →'}</button>
        <div style={{ height:4 }} />
      </form>
      <MNav />
    </div>
  )

  return null
}

function OrderCard({ order, statusLabel, statusColor, onAccept, onPreparing, onReady, onCancel }) {
  const [label, color] = [statusLabel(order.status), statusColor(order.status)]
  return (
    <div className="card" style={{ marginBottom:10 }}>
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:10 }}>
        <div>
          <div style={{ fontSize:10, color:'var(--ink-40)', fontWeight:700, textTransform:'uppercase', letterSpacing:'.04em', marginBottom:2 }}>{order.id.slice(0,8).toUpperCase()} · {new Date(order.created_at).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' })}</div>
          <div style={{ fontSize:15, fontWeight:800 }}>Commande #{order.id.slice(0,6)}</div>
        </div>
        <span className={`tag tag-${color}`}>{label}</span>
      </div>
      {order.items?.map(item => (
        <div key={item.id} style={{ fontSize:13, color:'var(--ink-60)', marginBottom:3 }}>{item.emoji} {item.name} ×{item.qty} — {(Number(item.price) * item.qty).toFixed(2)} €</div>
      ))}
      <div style={{ fontSize:12, color:'var(--ink-40)', margin:'8px 0' }}>📍 {order.address} · 💰 {Number(order.total).toFixed(2)} €</div>
      <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
        {order.status === 'pending' && (<>
          <button className="btn btn-ghost btn-sm" onClick={onCancel}>Refuser</button>
          <button className="btn btn-primary btn-sm" onClick={onAccept}>✓ Accepter</button>
        </>)}
        {order.status === 'accepted' && <button className="btn btn-primary btn-sm" onClick={onPreparing}>Commencer préparation</button>}
        {order.status === 'preparing' && <button className="btn btn-green btn-sm" onClick={onReady}>✓ Commande prête</button>}
        {['ready','delivering','delivered'].includes(order.status) && <span style={{ fontSize:12, color:'var(--ink-40)' }}>{order.status === 'delivered' ? 'Livraison terminée ✓' : 'En attente du livreur…'}</span>}
      </div>
    </div>
  )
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

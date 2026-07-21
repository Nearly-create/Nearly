-- ═══════════════════════════════════════════════════
-- NEARLY V1 — SUPABASE SCHEMA
-- Coller dans Supabase > SQL Editor > New Query > Run
-- ═══════════════════════════════════════════════════

-- ── PROFILES (extension de auth.users) ──
CREATE TABLE IF NOT EXISTS profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('client','merchant','driver')),
  name        TEXT NOT NULL,
  phone       TEXT,
  address     TEXT,
  -- merchant
  shop_name   TEXT,
  shop_cat    TEXT,
  -- driver
  vehicle     TEXT,
  online      BOOLEAN DEFAULT false,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ── PRODUCTS ──
CREATE TABLE IF NOT EXISTS products (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  price       NUMERIC(10,2) NOT NULL,
  stock       INT NOT NULL DEFAULT 0,
  emoji       TEXT DEFAULT '📦',
  category    TEXT NOT NULL,
  available   BOOLEAN DEFAULT true,
  weight_g    INT DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ── ORDERS ──
CREATE TABLE IF NOT EXISTS orders (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id     UUID REFERENCES profiles(id),
  merchant_id   UUID REFERENCES profiles(id),
  driver_id     UUID REFERENCES profiles(id),
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','accepted','preparing','ready','delivering','delivered','cancelled')),
  total         NUMERIC(10,2) NOT NULL,
  delivery_fee  NUMERIC(10,2) DEFAULT 0,
  address       TEXT NOT NULL,
  delivery_type TEXT DEFAULT 'standard',
  note          TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ── ORDER ITEMS ──
CREATE TABLE IF NOT EXISTS order_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID REFERENCES orders(id) ON DELETE CASCADE,
  product_id  UUID REFERENCES products(id),
  name        TEXT NOT NULL,
  emoji       TEXT,
  price       NUMERIC(10,2) NOT NULL,
  qty         INT NOT NULL DEFAULT 1
);

-- ── NOTIFICATIONS ──
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  body        TEXT,
  read        BOOLEAN DEFAULT false,
  order_id    UUID REFERENCES orders(id),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ═══════ ROW LEVEL SECURITY ═══════

ALTER TABLE profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE products       ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders         ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items    ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications  ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "Profil visible par tous"     ON profiles FOR SELECT USING (true);
CREATE POLICY "Modifier son propre profil"  ON profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Créer son profil"            ON profiles FOR INSERT WITH CHECK (auth.uid() = id);

-- PRODUCTS
CREATE POLICY "Produits lisibles par tous"  ON products FOR SELECT USING (true);
CREATE POLICY "Commerçant gère ses produits"
  ON products FOR ALL USING (auth.uid() = merchant_id);

-- ORDERS
CREATE POLICY "Client voit ses commandes"
  ON orders FOR SELECT USING (
    auth.uid() = client_id OR
    auth.uid() = merchant_id OR
    auth.uid() = driver_id
  );
CREATE POLICY "Client crée une commande"
  ON orders FOR INSERT WITH CHECK (auth.uid() = client_id);
CREATE POLICY "Mise à jour commande"
  ON orders FOR UPDATE USING (
    auth.uid() = client_id OR
    auth.uid() = merchant_id OR
    auth.uid() = driver_id
  );

-- ORDER ITEMS
CREATE POLICY "Items visibles par les parties"
  ON order_items FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM orders o WHERE o.id = order_id AND (
        o.client_id = auth.uid() OR
        o.merchant_id = auth.uid() OR
        o.driver_id = auth.uid()
      )
    )
  );
CREATE POLICY "Insérer items" ON order_items FOR INSERT WITH CHECK (true);

-- NOTIFICATIONS
CREATE POLICY "Voir ses notifs"    ON notifications FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Créer une notif"    ON notifications FOR INSERT WITH CHECK (true);
CREATE POLICY "Marquer lue"        ON notifications FOR UPDATE USING (auth.uid() = user_id);

-- ═══════ REALTIME ═══════
-- Active le realtime sur orders et notifications
ALTER PUBLICATION supabase_realtime ADD TABLE orders;
ALTER PUBLICATION supabase_realtime ADD TABLE notifications;

-- ═══════ TRIGGER updated_at ═══════
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ═══════ TRIGGER AUTO-PROFIL ═══════
-- Crée automatiquement un profil vide à l'inscription
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (id, role, name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'role', 'client'),
    COALESCE(NEW.raw_user_meta_data->>'name', 'Utilisateur')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ═══════ DONNÉES DE TEST ═══════
-- (optionnel — à supprimer en production)
-- Tu peux créer des comptes via l'interface d'inscription
-- et modifier leur rôle directement dans Supabase > Table Editor > profiles

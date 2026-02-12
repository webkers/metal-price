-- 낙찰 수거관리 테이블 생성

-- 1. winning_bids 테이블 (낙찰 정보)
CREATE TABLE winning_bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_title text NOT NULL CHECK (char_length(announcement_title) >= 1 AND char_length(announcement_title) <= 500),
  region_sido text NOT NULL,
  region_sigungu text,
  winning_amount numeric(15,2) NOT NULL CHECK (winning_amount >= 0),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'completed')),
  elevator_bid_id uuid REFERENCES elevator_bids(id) ON DELETE SET NULL,
  memo text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

COMMENT ON TABLE winning_bids IS '낙찰 정보';
COMMENT ON COLUMN winning_bids.status IS '수거현황: waiting=수거대기, in_progress=수거중, completed=수거완료';

-- 2. winning_bid_items 테이블 (낙찰 물건 항목)
CREATE TABLE winning_bid_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  winning_bid_id uuid NOT NULL REFERENCES winning_bids(id) ON DELETE CASCADE,
  item_name text NOT NULL CHECK (char_length(item_name) >= 1 AND char_length(item_name) <= 200),
  quantity integer NOT NULL CHECK (quantity > 0),
  created_at timestamptz DEFAULT now()
);

COMMENT ON TABLE winning_bid_items IS '낙찰 물건 항목';

-- 3. winning_bid_collections 테이블 (수거 기록)
CREATE TABLE winning_bid_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  winning_bid_item_id uuid NOT NULL REFERENCES winning_bid_items(id) ON DELETE CASCADE,
  collected_quantity integer NOT NULL CHECK (collected_quantity > 0),
  collection_date date NOT NULL DEFAULT CURRENT_DATE,
  memo text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now()
);

COMMENT ON TABLE winning_bid_collections IS '수거 기록';

-- RLS 활성화
ALTER TABLE winning_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE winning_bid_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE winning_bid_collections ENABLE ROW LEVEL SECURITY;

-- RLS 정책: admin만 CRUD 가능
CREATE POLICY "Only admins can manage winning_bids" ON winning_bids
  FOR ALL USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

CREATE POLICY "Only admins can manage winning_bid_items" ON winning_bid_items
  FOR ALL USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

CREATE POLICY "Only admins can manage winning_bid_collections" ON winning_bid_collections
  FOR ALL USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

-- updated_at 자동 업데이트 트리거
CREATE OR REPLACE FUNCTION update_winning_bids_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_winning_bids_updated_at
  BEFORE UPDATE ON winning_bids
  FOR EACH ROW EXECUTE FUNCTION update_winning_bids_updated_at();

-- 인덱스
CREATE INDEX idx_winning_bids_status ON winning_bids(status);
CREATE INDEX idx_winning_bids_region_sido ON winning_bids(region_sido);
CREATE INDEX idx_winning_bids_created_at ON winning_bids(created_at DESC);
CREATE INDEX idx_winning_bid_items_bid_id ON winning_bid_items(winning_bid_id);
CREATE INDEX idx_winning_bid_collections_item_id ON winning_bid_collections(winning_bid_item_id);

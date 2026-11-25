export const SEVERITY = {
  low: { label: 'Rendah', color: '#e6b422' },
  medium: { label: 'Sedang', color: '#f08a2c' },
  high: { label: 'Tinggi', color: '#e03a3e' },
  critical: { label: 'Kritis', color: '#8e1b25' },
}
export const TYPES = {
  traffic_congestion: 'Kemacetan',
  accident: 'Kecelakaan',
  flooding: 'Banjir',
  landslide: 'Longsor',
  fallen_tree: 'Pohon tumbang',
  road_closure: 'Jalan ditutup',
  road_construction: 'Perbaikan jalan',
  demonstration: 'Demonstrasi',
  other: 'Hambatan lain',
}
export const VERIFICATION = {
  unverified: 'Belum diverifikasi',
  corroborated: 'Didukung beberapa sumber',
  officially_confirmed: 'Dikonfirmasi resmi',
  resolved: 'Selesai',
  expired: 'Kedaluwarsa',
}
export const METHOD = {
  explicit_distance: 'Jarak disebut sumber',
  landmark_segment: 'Ruas antar landmark',
  ai_estimate: 'Estimasi AI',
}

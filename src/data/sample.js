// DATA CONTOH. Koordinat hanya perkiraan untuk demo UI (format GeoJSON: [lng, lat]).
const now = Date.now()
const ago = (m) => new Date(now - m * 60000).toISOString()

export const incidents = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [115.1770, -8.7150] },
      properties: { id: 1, incident_type: 'traffic_congestion', title: 'Kemacetan panjang arah Kuta',
        description: 'Laporan kendaraan merayap dari Simpang Siur menuju Kuta akibat kecelakaan.',
        road_name: 'Jalan Bypass Ngurah Rai', direction: 'Menuju Kuta', severity: 'high',
        verification_status: 'corroborated', confidence_score: 0.78, source_count: 3,
        location_quality: 'matched', first_seen_at: ago(95), last_seen_at: ago(12),
        sources: [{ platform: 'instagram', author: 'infobali', url: 'https://www.instagram.com/p/example/' },
                  { platform: 'news', author: 'RSS Bali', url: 'https://example.com/berita-1' }] } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [115.2191, -8.6500] },
      properties: { id: 2, incident_type: 'accident', title: 'Kecelakaan roda dua',
        description: 'Kecelakaan di persimpangan, satu lajur tertutup sementara.',
        road_name: 'Jalan Raya Sanur', direction: 'Dua arah', severity: 'medium',
        verification_status: 'unverified', confidence_score: 0.52, source_count: 1,
        location_quality: 'approximate', first_seen_at: ago(40), last_seen_at: ago(40),
        sources: [{ platform: 'instagram', author: 'bali_update', url: 'https://www.instagram.com/p/example2/' }] } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [115.1889, -8.5069] },
      properties: { id: 3, incident_type: 'flooding', title: 'Genangan air setinggi lutut',
        description: 'Banjir di ruas jalan, kendaraan kecil disarankan memutar.',
        road_name: 'Jalan Raya Canggu', direction: 'Dua arah', severity: 'critical',
        verification_status: 'officially_confirmed', confidence_score: 0.91, source_count: 4,
        location_quality: 'matched', first_seen_at: ago(180), last_seen_at: ago(5),
        sources: [{ platform: 'news', author: 'Portal Berita Bali', url: 'https://example.com/berita-2' }] } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [115.2625, -8.5069] },
      properties: { id: 4, incident_type: 'road_construction', title: 'Perbaikan jalan, buka-tutup lajur',
        description: 'Pengerjaan aspal, lalu lintas diatur bergantian.',
        road_name: 'Jalan Raya Ubud', direction: 'Menuju Ubud', severity: 'low',
        verification_status: 'officially_confirmed', confidence_score: 0.85, source_count: 2,
        location_quality: 'matched', first_seen_at: ago(600), last_seen_at: ago(60),
        sources: [{ platform: 'news', author: 'Dinas PUPR', url: 'https://example.com/info-3' }] } },
  ],
}

export const roads = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { incident_id: 1, severity: 'high', estimated_length_meters: 1500, estimation_method: 'landmark_segment', impact_status: 'estimated' },
      geometry: { type: 'LineString', coordinates: [[115.1752, -8.7090], [115.1760, -8.7120], [115.1770, -8.7150], [115.1783, -8.7188], [115.1795, -8.7222]] } },
    { type: 'Feature', properties: { incident_id: 3, severity: 'critical', estimated_length_meters: 600, estimation_method: 'explicit_distance', impact_status: 'estimated' },
      geometry: { type: 'LineString', coordinates: [[115.1872, -8.5052], [115.1889, -8.5069], [115.1906, -8.5084]] } },
  ],
}

export const impacts = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { incident_id: 1, severity: 'high', uncertainty_level: 'medium' },
      geometry: { type: 'Polygon', coordinates: [[[115.1742, -8.7088], [115.1775, -8.7092], [115.1808, -8.7224], [115.1781, -8.7234], [115.1742, -8.7088]]] } },
    { type: 'Feature', properties: { incident_id: 3, severity: 'critical', uncertainty_level: 'low' },
      geometry: { type: 'Polygon', coordinates: [[[115.1865, -8.5058], [115.1880, -8.5045], [115.1915, -8.5078], [115.1898, -8.5092], [115.1865, -8.5058]]] } },
  ],
}

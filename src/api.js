import { incidents, roads, impacts } from './data/sample'

const get = async (path) => {
  const res = await fetch(path)
  if (!res.ok) throw new Error(res.statusText)
  return res.json()
}

// Coba backend dulu; jika belum jalan, pakai data contoh agar UI tetap bisa dipakai.
export async function loadMapData() {
  try {
    const [i, r, p] = await Promise.all([
      get('/api/map/incidents'), get('/api/map/affected-roads'), get('/api/map/impact-areas'),
    ])
    return { incidents: i, roads: r, impacts: p, live: true }
  } catch {
    return { incidents, roads, impacts, live: false }
  }
}

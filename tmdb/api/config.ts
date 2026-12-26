/** TMDB gives out two kinds of key. The long "read access token" goes in a header, the short "API key" in the address. */
const key = (process.env.TMDB_KEY ?? "").trim()
const short = /^[0-9a-f]{32}$/i.test(key)

export const hasKey = key.length > 0

const apiConfig: {
  baseUrl: string
  defaultHeaders: Record<string, string>
  defaultParams: Record<string, string>
} = {
  baseUrl: process.env.TMDB_URL ?? "https://api.themoviedb.org/3",
  defaultHeaders: {
    "Content-Type": "application/json",
    ...(key && !short ? { Authorization: `Bearer ${key}` } : {}),
  },
  defaultParams: short ? { api_key: key } : {},
}

export default apiConfig

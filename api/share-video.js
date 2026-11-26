export default async function handler(request, response) {
  const id = new URL(request.url, 'http://localhost').searchParams.get('id')
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!id || !supabaseUrl || !supabaseKey) {
    response.status(302).setHeader('Location', '/').end()
    return
  }

  let video = null
  try {
    const url = new URL(`${supabaseUrl}/rest/v1/home_videos`)
    url.searchParams.set('select', 'id,title,channel,youtube_url,thumbnail_url,published')
    url.searchParams.set('id', `eq.${id}`)
    url.searchParams.set('published', 'eq.true')
    const result = await fetch(url, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    })
    if (result.ok) {
      const rows = await result.json()
      video = rows?.[0] || null
    }
  } catch {
    video = null
  }

  if (!video) {
    response.status(302).setHeader('Location', '/').end()
    return
  }

  let image = video.thumbnail_url
  if (!image) {
    try {
      const url = new URL(video.youtube_url)
      const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '')
      let videoId = null
      if (host === 'youtu.be') videoId = url.pathname.slice(1).split('/')[0]
      if (host.includes('youtube.com')) videoId = url.searchParams.get('v')
      if (videoId) image = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
    } catch {
      image = null
    }
  }

  const origin = `${request.headers['x-forwarded-proto'] || 'https'}://${request.headers['x-forwarded-host'] || request.headers.host}`
  const escaped = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char])
  const title = escaped(video.title)
  const channel = escaped(video.channel)
  const ogImage = escaped(image || `${origin}/logo.png`)

  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300')
  response.status(200).send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <meta name="description" content="${channel}" />
    <meta property="og:type" content="video.other" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${channel}" />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:image:secure_url" content="${ogImage}" />
    <meta property="og:image:width" content="1280" />
    <meta property="og:image:height" content="720" />
    <meta property="og:url" content="${escaped(origin)}/share/video/${escaped(video.id)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${channel}" />
    <meta name="twitter:image" content="${ogImage}" />
  </head>
  <body>
    <script>window.location.replace('/?video=${encodeURIComponent(video.id)}#youtube-videos')</script>
  </body>
</html>`)
}

import sharp from 'sharp'

const PROFILE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const FEATURED_ID_PATTERN = /^featured-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i
const MAX_SOURCE_IMAGE_BYTES = 12 * 1024 * 1024

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char])
}

function absoluteImageUrl(value, origin) {
  try {
    const image = new URL(value || `${origin}/logo.png`, origin)
    if (image.protocol === 'http:' || image.protocol === 'https:') return image.href
  } catch {
    return `${origin}/logo.png`
  }
  return `${origin}/logo.png`
}

function isSupabaseStorageImage(value, supabaseUrl) {
  try {
    const image = new URL(value)
    const supabase = new URL(supabaseUrl)
    return image.protocol === 'https:'
      && image.hostname === supabase.hostname
      && image.pathname.startsWith('/storage/v1/object/public/')
  } catch {
    return false
  }
}

export default async function handler(request, response) {
  const requestUrl = new URL(request.url, 'http://localhost')
  const id = requestUrl.searchParams.get('id')
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!id || (!PROFILE_ID_PATTERN.test(id) && !FEATURED_ID_PATTERN.test(id))) {
    return response.status(404).send('Teacher not found')
  }
  if (!supabaseUrl || !supabaseKey) {
    console.error('Teacher share page is missing Supabase server configuration')
    return response.status(500).send('Teacher share page is not configured')
  }

  const featuredId = id.match(FEATURED_ID_PATTERN)?.[1]
  const table = featuredId ? 'home_featured_teachers' : 'profiles'
  const query = new URL(`${supabaseUrl}/rest/v1/${table}`)
  query.searchParams.set('select', featuredId ? 'id,name,headline,photo_url' : 'id,full_name,headline,avatar_url')
  query.searchParams.set('id', `eq.${featuredId || id}`)
  if (featuredId) query.searchParams.set('published', 'eq.true')
  else {
    query.searchParams.set('role', 'eq.teacher')
    query.searchParams.set('show_on_home', 'eq.true')
  }

  let result
  try {
    result = await fetch(query, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    })
  } catch (error) {
    console.error('Teacher share page lookup failed', error)
    return response.status(502).send('Teacher share page could not be loaded')
  }
  if (!result.ok) {
    console.error('Teacher share page lookup failed', result.status)
    return response.status(502).send('Teacher share page could not be loaded')
  }

  const teacher = (await result.json())?.[0]
  if (!teacher) return response.status(404).send('Teacher not found')

  const origin = `${request.headers['x-forwarded-proto'] || 'https'}://${request.headers['x-forwarded-host'] || request.headers.host}`
  const teacherName = featuredId ? teacher.name : teacher.full_name
  const title = escapeHtml(teacherName)
  const description = escapeHtml(teacher.headline || (featuredId ? teacher.name : teacher.full_name))
  const sourceImage = featuredId ? teacher.photo_url : teacher.avatar_url
  const sourceImageUrl = absoluteImageUrl(sourceImage, origin)
  const usesOptimizedImage = Boolean(sourceImage && isSupabaseStorageImage(sourceImageUrl, supabaseUrl))

  if (requestUrl.searchParams.get('format') === 'image') {
    if (!sourceImage || !isSupabaseStorageImage(sourceImageUrl, supabaseUrl)) {
      response.setHeader('Cache-Control', 'public, max-age=300')
      return response.status(302).setHeader('Location', sourceImageUrl).end()
    }

    let imageResponse
    try {
      imageResponse = await fetch(sourceImageUrl, { signal: AbortSignal.timeout(10000) })
    } catch (error) {
      console.error('Teacher share image fetch failed', error)
      return response.status(502).send('Teacher share image could not be loaded')
    }
    if (!imageResponse.ok) {
      console.error('Teacher share image fetch failed', imageResponse.status)
      return response.status(502).send('Teacher share image could not be loaded')
    }
    if (!imageResponse.headers.get('content-type')?.startsWith('image/')) {
      console.error('Teacher share image has an unsupported content type')
      return response.status(502).send('Teacher share image is not a supported image')
    }

    const contentLength = Number(imageResponse.headers.get('content-length'))
    if (contentLength > MAX_SOURCE_IMAGE_BYTES) {
      console.error('Teacher share image exceeds the source size limit')
      return response.status(502).send('Teacher share image is too large')
    }

    let optimizedImage
    try {
      const sourceBuffer = Buffer.from(await imageResponse.arrayBuffer())
      if (sourceBuffer.length > MAX_SOURCE_IMAGE_BYTES) {
        console.error('Teacher share image exceeds the source size limit')
        return response.status(502).send('Teacher share image is too large')
      }
      optimizedImage = await sharp(sourceBuffer, { limitInputPixels: 40000000 })
        .rotate()
        .resize(1200, 1500, { fit: 'cover', position: 'attention' })
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer()
    } catch (error) {
      console.error('Teacher share image optimization failed', error)
      return response.status(502).send('Teacher share image could not be optimized')
    }

    response.setHeader('Content-Type', 'image/jpeg')
    response.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800')
    return response.status(200).send(optimizedImage)
  }

  const imageUrl = usesOptimizedImage
    ? `${origin}/api/share-teacher?id=${encodeURIComponent(id)}&format=image`
    : sourceImageUrl
  const image = escapeHtml(imageUrl)
  const imageDimensions = usesOptimizedImage
    ? `<meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="1500" />`
    : ''
  const shareUrl = `${origin}/share/teacher/${encodeURIComponent(id)}?preview=2`
  const destination = `/#teacher-${encodeURIComponent(id)}`

  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300')
  return response.status(200).send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta property="og:type" content="profile" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:secure_url" content="${image}" />
    ${imageDimensions}
    <meta property="og:image:alt" content="${title}" />
    <meta property="og:url" content="${escapeHtml(shareUrl)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${image}" />
  </head>
  <body>
    <script>window.location.replace('${destination}')</script>
  </body>
</html>`)
}

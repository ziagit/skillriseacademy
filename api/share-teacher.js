const PROFILE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const FEATURED_ID_PATTERN = /^featured-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i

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

export default async function handler(request, response) {
  const id = new URL(request.url, 'http://localhost').searchParams.get('id')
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
  const title = escapeHtml(featuredId ? teacher.name : teacher.full_name)
  const description = escapeHtml(teacher.headline || (featuredId ? teacher.name : teacher.full_name))
  const image = escapeHtml(absoluteImageUrl(featuredId ? teacher.photo_url : teacher.avatar_url, origin))
  const shareUrl = `${origin}/share/teacher/${encodeURIComponent(id)}`

  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300')
  return response.status(200).send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${escapeHtml(shareUrl)}" />
    <meta property="og:type" content="profile" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:secure_url" content="${image}" />
    <meta property="og:url" content="${escapeHtml(shareUrl)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${image}" />
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: #f8fafc; color: #0f172a; font-family: Arial, sans-serif; }
      main { width: min(100%, 560px); overflow: hidden; border: 1px solid #e2e8f0; border-radius: 16px; background: #fff; box-shadow: 0 12px 32px rgb(15 23 42 / 10%); }
      img { display: block; width: 100%; max-height: 560px; object-fit: cover; background: #f1f5f9; }
      section { padding: 24px; }
      .brand { margin: 0 0 8px; color: #0056d2; font-size: 13px; font-weight: 700; }
      h1 { margin: 0; font-size: clamp(24px, 6vw, 32px); line-height: 1.2; }
      .headline { margin: 12px 0 0; color: #475569; font-size: 16px; line-height: 1.6; }
      .home { display: inline-block; margin-top: 20px; color: #0056d2; font-size: 14px; font-weight: 700; text-decoration: none; }
      .home:hover { text-decoration: underline; }
    </style>
  </head>
  <body>
    <main>
      <img src="${image}" alt="${title}" />
      <section>
        <p class="brand">SkillRise Academy · Teacher</p>
        <h1>${title}</h1>
        <p class="headline">${description}</p>
        <a class="home" href="/">SkillRise Academy</a>
      </section>
    </main>
  </body>
</html>`)
}

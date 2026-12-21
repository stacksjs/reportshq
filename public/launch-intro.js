// The dashboard can finish launching offline, even if its icon is unavailable.
function showLaunchIntro() {
  const key = 'reportshq:launch'
  try {
    if (sessionStorage.getItem(key))
      return
    sessionStorage.setItem(key, '1')
  }
  catch {
    // Without a per-tab guard a blocked storage policy would replay on every link.
    return
  }

  // A slow script must never cover a dashboard already in use.
  const paint = performance.getEntriesByName('first-contentful-paint')[0]
  if (paint && performance.now() - paint.startTime > 250)
    return
  const root = document.documentElement
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  if (motion.matches || document.visibilityState === 'hidden' || window.self !== window.top
    || !document.body)
    return

  const mode = root.dataset.theme || root.dataset.colorMode
  const dark = mode === 'dark' || root.classList.contains('dark')
    || (mode !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.setAttribute('data-launch-intro', '')
  const panel = host.attachShadow({ mode: 'open' })
  panel.innerHTML = `
    <style>
      :host {
        all: initial;
        --brand: ${dark ? '#90a2ff' : '#3a4fd0'};
        display: grid;
        position: fixed;
        inset: 0;
        z-index: 2147483646;
        place-items: center;
        pointer-events: none;
        color: ${dark ? '#f7f8fb' : '#151921'};
        background: radial-gradient(ellipse 68% 60% at 50% 47%, ${dark ? '#90a2ff18' : '#3a4fd00c'}, transparent), ${dark ? '#0c1126' : '#f6f7ff'};
        animation: leave 230ms 590ms ease-in both;
      }
      div {
        display: flex;
        align-items: center;
        gap: .38em;
        font: 690 clamp(26px, 9vw, 48px)/1.2 system-ui, sans-serif;
        letter-spacing: -.043em;
        animation: settle 440ms cubic-bezier(.2,.78,.22,1) both;
      }
      img {
        width: 1.32em;
        height: 1.32em;
        border-radius: 26%;
        box-shadow: 0 .16em .5em ${dark ? '#90a2ff25' : '#3a4fd026'};
      }
      span { animation: reveal 380ms 50ms cubic-bezier(.22,.8,.22,1) both; }
      b { color: var(--brand); font-weight: inherit; }
      @keyframes settle { from { transform: translateY(6px) scale(.94); opacity: .35 } }
      @keyframes reveal { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0) } }
      @keyframes leave { from { opacity: 1 } to { opacity: 0; visibility: hidden } }
      @media (prefers-reduced-motion: reduce), print { :host { display: none } }
    </style>
    <div><span>Reports<b>HQ</b></span></div>
  `
  const icon = new Image()
  icon.alt = ''
  icon.src = '/favicon.svg'
  icon.onerror = () => icon.remove()
  panel.querySelector('div').prepend(icon)
  const events = ['pointerdown', 'keydown', 'pagehide', 'wheel']
  const timer = setTimeout(dismiss, 950)
  function dismiss() {
    host.remove()
    clearTimeout(timer)
    for (const event of events)
      window.removeEventListener(event, dismiss, true)
  }
  for (const event of events)
    window.addEventListener(event, dismiss, { capture: true, passive: true })
  host.addEventListener('animationend', (event) => {
    if (event.animationName === 'leave')
      dismiss()
  })
  document.body.append(host)
}

showLaunchIntro()

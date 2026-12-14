/*
 * Shared interactive runtime for ReportsHQ chart web components:
 *  - Roving-tabindex keyboard navigation (ArrowLeft/Right/Home/End on bars,
 *    line points, donut slices; 2D Arrow keys on heatmap grids)
 *  - Accessible hover/focus/touch tooltip (WCAG 1.4.13 compliant: Escape
 *    dismisses, viewport-clamped) and LineChart vertical crosshair.
 */
;(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || window.__rhqChartsInteract)
    return
  window.__rhqChartsInteract = true

  const MARK_SELECTOR = '.chart-hit, .chart-bar, .chart-slice, .heat-cell'
  let tooltipEl = null
  let activeTarget = null
  let activeCrosshair = null

  function ensureTooltip() {
    if (tooltipEl && tooltipEl.isConnected)
      return tooltipEl
    tooltipEl = document.createElement('div')
    tooltipEl.id = 'rhq-chart-tooltip'
    tooltipEl.setAttribute('role', 'tooltip')
    tooltipEl.hidden = true
    document.body.appendChild(tooltipEl)
    return tooltipEl
  }

  function hideCrosshair() {
    if (activeCrosshair) {
      activeCrosshair.setAttribute('hidden', '')
      activeCrosshair = null
    }
  }

  function hideTooltip() {
    if (tooltipEl)
      tooltipEl.hidden = true
    activeTarget = null
    hideCrosshair()
  }

  function showTooltipFor(target, pointerEvent) {
    if (!target || !target.matches || !target.matches(MARK_SELECTOR))
      return
    const series = target.getAttribute('data-series') || ''
    const label = target.getAttribute('data-label') || ''
    const value = target.getAttribute('data-value') || ''
    const fallback = target.getAttribute('aria-label') || ''
    if (!value && !fallback)
      return

    const tip = ensureTooltip()
    tip.textContent = ''
    if (value) {
      if (series && series !== 'total') {
        const sEl = document.createElement('div')
        sEl.className = 'rhq-tip-series'
        sEl.textContent = series
        tip.appendChild(sEl)
      }
      const row = document.createElement('div')
      row.className = 'rhq-tip-row'
      if (label) {
        const lEl = document.createElement('span')
        lEl.className = 'rhq-tip-label'
        lEl.textContent = label
        row.appendChild(lEl)
      }
      const vEl = document.createElement('strong')
      vEl.className = 'rhq-tip-value'
      vEl.textContent = value
      row.appendChild(vEl)
      tip.appendChild(row)
    }
    else {
      tip.textContent = fallback
    }

    tip.hidden = false
    activeTarget = target

    const rect = target.getBoundingClientRect()
    const anchorX = pointerEvent && typeof pointerEvent.clientX === 'number' ? pointerEvent.clientX : (rect.left + rect.width / 2)
    const anchorY = pointerEvent && typeof pointerEvent.clientY === 'number' ? pointerEvent.clientY : rect.top
    const tipRect = tip.getBoundingClientRect()
    const margin = 10
    const left = Math.min(window.innerWidth - tipRect.width - margin, Math.max(margin, anchorX - tipRect.width / 2))
    let top = anchorY - tipRect.height - 12
    if (top < margin)
      top = Math.min(window.innerHeight - tipRect.height - margin, anchorY + 14)

    tip.style.left = `${Math.round(left)}px`
    tip.style.top = `${Math.round(top)}px`

    if (target.classList.contains('chart-hit')) {
      const svg = target.closest('svg')
      const cx = target.getAttribute('cx')
      const line = svg ? svg.querySelector('.chart-crosshair') : null
      if (line && cx !== null) {
        if (activeCrosshair && activeCrosshair !== line)
          activeCrosshair.setAttribute('hidden', '')
        line.setAttribute('x1', cx)
        line.setAttribute('x2', cx)
        line.removeAttribute('hidden')
        activeCrosshair = line
      }
    }
    else {
      hideCrosshair()
    }
  }

  function moveFocus(list, current, nextIndex) {
    if (!list.length)
      return
    const idx = Math.max(0, Math.min(list.length - 1, nextIndex))
    const target = list[idx]
    if (!target || target === current)
      return
    current.setAttribute('tabindex', '-1')
    target.setAttribute('tabindex', '0')
    target.focus()
    showTooltipFor(target, null)
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (activeTarget)
        hideTooltip()
      return
    }

    const target = event.target
    if (!target || !target.matches || !target.matches(MARK_SELECTOR))
      return

    const key = event.key
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'Home' && key !== 'End')
      return

    if (target.classList.contains('heat-cell')) {
      const grid = target.closest('[role="grid"]')
      if (!grid)
        return
      const row = Number(target.getAttribute('data-row') || '0')
      const col = Number(target.getAttribute('data-col') || '0')
      const rows = Array.prototype.slice.call(grid.querySelectorAll('[role="row"]'))
      const currentRowCells = rows[row] ? Array.prototype.slice.call(rows[row].querySelectorAll('.heat-cell')) : []
      let nextRow = row
      let nextCol = col
      if (key === 'ArrowLeft') nextCol = Math.max(0, col - 1)
      else if (key === 'ArrowRight') nextCol = Math.min(currentRowCells.length - 1, col + 1)
      else if (key === 'ArrowUp') nextRow = Math.max(0, row - 1)
      else if (key === 'ArrowDown') nextRow = Math.min(rows.length - 1, row + 1)
      else if (key === 'Home') nextCol = 0
      else if (key === 'End') nextCol = Math.max(0, currentRowCells.length - 1)

      const targetRowCells = rows[nextRow] ? Array.prototype.slice.call(rows[nextRow].querySelectorAll('.heat-cell')) : []
      const dest = targetRowCells[Math.min(nextCol, Math.max(0, targetRowCells.length - 1))]
      if (dest && dest !== target) {
        event.preventDefault()
        target.setAttribute('tabindex', '-1')
        dest.setAttribute('tabindex', '0')
        dest.focus()
        showTooltipFor(dest, null)
      }
      return
    }

    const host = target.closest('stacks-bar-chart, stacks-line-chart, stacks-donut-chart, svg')
    if (!host)
      return
    const selector = target.classList.contains('chart-bar')
      ? '.chart-bar[tabindex]'
      : target.classList.contains('chart-hit')
        ? '.chart-hit[tabindex]'
        : '.chart-slice[tabindex]'
    const marks = Array.prototype.slice.call(host.querySelectorAll(selector))
    const curIdx = marks.indexOf(target)
    if (curIdx === -1)
      return

    let nextIdx = curIdx
    if (key === 'ArrowLeft' || key === 'ArrowUp') nextIdx = Math.max(0, curIdx - 1)
    else if (key === 'ArrowRight' || key === 'ArrowDown') nextIdx = Math.min(marks.length - 1, curIdx + 1)
    else if (key === 'Home') nextIdx = 0
    else if (key === 'End') nextIdx = marks.length - 1

    if (nextIdx !== curIdx) {
      event.preventDefault()
      moveFocus(marks, target, nextIdx)
    }
  })

  document.addEventListener('pointerover', (event) => {
    const target = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (target)
      showTooltipFor(target, event)
  })

  document.addEventListener('pointermove', (event) => {
    if (activeTarget && event.target && event.target.closest && event.target.closest(MARK_SELECTOR) === activeTarget)
      showTooltipFor(activeTarget, event)
  })

  document.addEventListener('pointerout', (event) => {
    if (!activeTarget)
      return
    const related = event.relatedTarget
    if (related && (related === tooltipEl || (tooltipEl && tooltipEl.contains(related))))
      return
    const leaving = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (leaving === activeTarget)
      hideTooltip()
  })

  document.addEventListener('focusin', (event) => {
    const target = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (target)
      showTooltipFor(target, null)
  })

  document.addEventListener('focusout', (event) => {
    if (activeTarget && event.target === activeTarget)
      hideTooltip()
  })

  window.addEventListener('scroll', hideTooltip, { passive: true, capture: true })
})()

/*
 * Shared interactive runtime for ReportsHQ chart web components:
 *  - Roving-tabindex keyboard navigation (ArrowLeft/Right/Home/End on bars,
 *    line points, donut slices; 2D Arrow keys on heatmap grids)
 *  - Accessible hover/focus/touch tooltip (WCAG 1.4.13 compliant: Escape
 *    dismisses, viewport-clamped) and LineChart vertical crosshair
 *  - Click/Enter selection dispatching `rhq:select` for cross-filtering & drill-through
 *  - Client-side TableChart column sorting and row filtering
 *  - Zero-dependency per-chart SVG/PNG snapshot export (`window.reportshqExportChart`)
 *  - Standalone `<reportshq-report>` full-report embed custom element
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

  function emitSelect(target) {
    const host = target.closest('[data-block-id], stacks-bar-chart, stacks-line-chart, stacks-donut-chart, stacks-table-chart, stacks-pivot-table, stacks-combo-chart, stacks-heatmap-chart')
    const blockIdAttr = host ? host.getAttribute('data-block-id') : null
    const detail = {
      blockId: blockIdAttr ? Number(blockIdAttr) : null,
      series: target.getAttribute('data-series') || '',
      label: target.getAttribute('data-label') || '',
      bucket: target.getAttribute('data-bucket') || '',
      value: target.getAttribute('data-value') || '',
    }
    target.dispatchEvent(new CustomEvent('rhq:select', { bubbles: true, composed: true, detail }))
  }

  document.addEventListener('click', (event) => {
    // 1. Sortable TableChart column header click
    const th = event.target && event.target.closest ? event.target.closest('th[data-sort-col]') : null
    if (th) {
      const table = th.closest('table.rhq-sortable-table')
      const tbody = table ? table.querySelector('tbody') : null
      if (table && tbody) {
        const colIdx = Number(th.getAttribute('data-sort-col') || '0')
        const sortType = th.getAttribute('data-sort-type') || 'text'
        const currentDir = th.getAttribute('aria-sort') === 'ascending' ? 'ascending' : th.getAttribute('aria-sort') === 'descending' ? 'descending' : 'none'
        const nextDir = currentDir === 'descending' ? 'ascending' : 'descending'
        for (const header of table.querySelectorAll('th[data-sort-col]'))
          header.removeAttribute('aria-sort')
        th.setAttribute('aria-sort', nextDir)

        const rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'))
        rows.sort((a, b) => {
          const aCell = a.children[colIdx]
          const bCell = b.children[colIdx]
          const aRaw = aCell ? (aCell.getAttribute('data-sort-val') ?? aCell.textContent ?? '') : ''
          const bRaw = bCell ? (bCell.getAttribute('data-sort-val') ?? bCell.textContent ?? '') : ''
          const cmp = sortType === 'num'
            ? (Number(aRaw) || 0) - (Number(bRaw) || 0)
            : String(aRaw).localeCompare(String(bRaw))
          return nextDir === 'ascending' ? cmp : -cmp
        })
        for (const r of rows)
          tbody.appendChild(r)
      }
      return
    }

    // 2. Mark or table row selection for cross-filtering / drill-through
    const mark = event.target && event.target.closest ? event.target.closest(`${MARK_SELECTOR}, .rhq-table-row`) : null
    if (mark)
      emitSelect(mark)
  })

  // Live row filter for TableChart `.rhq-table-search`
  document.addEventListener('input', (event) => {
    const input = event.target && event.target.matches && event.target.matches('.rhq-table-search') ? event.target : null
    if (!input)
      return
    const figure = input.closest('figure')
    if (!figure)
      return
    const needle = String(input.value || '').trim().toLowerCase()
    for (const row of figure.querySelectorAll('tbody tr')) {
      const text = (row.textContent || '').toLowerCase()
      row.hidden = needle.length > 0 && !text.includes(needle)
    }
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (activeTarget)
        hideTooltip()
      return
    }

    const target = event.target
    if (!target || !target.matches || !target.matches(MARK_SELECTOR))
      return

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      emitSelect(target)
      return
    }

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

    const host = target.closest('stacks-bar-chart, stacks-line-chart, stacks-donut-chart, stacks-combo-chart, svg')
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

  /**
   * Zero-dependency chart snapshot exporter (SVG or PNG) for any ReportsHQ
   * chart element or container containing an `<svg>`.
   */
  window.reportshqExportChart = function reportshqExportChart(element, format, baseName) {
    const svg = element && element.tagName && element.tagName.toLowerCase() === 'svg'
      ? element
      : element && element.querySelector
        ? element.querySelector('svg')
        : null
    if (!svg)
      return false

    const clone = svg.cloneNode(true)
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    const box = svg.getBoundingClientRect()
    const width = Math.max(320, Math.round(box.width || 720))
    const height = Math.max(180, Math.round(box.height || 260))
    clone.setAttribute('width', String(width))
    clone.setAttribute('height', String(height))

    const serialized = new XMLSerializer().serializeToString(clone)
    const slug = String(baseName || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart'

    const triggerDownload = (href, name) => {
      const a = document.createElement('a')
      a.href = href
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
    }

    if (format === 'svg') {
      const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      triggerDownload(url, `${slug}.svg`)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return true
    }

    const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    const img = new Image()
    img.onload = () => {
      const scale = 2
      const canvas = document.createElement('canvas')
      canvas.width = width * scale
      canvas.height = height * scale
      const ctx = canvas.getContext('2d')
      if (ctx) {
        const bg = getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() || '#ffffff'
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.scale(scale, scale)
        ctx.drawImage(img, 0, 0, width, height)
        triggerDownload(canvas.toDataURL('image/png'), `${slug}.png`)
      }
      URL.revokeObjectURL(url)
    }
    img.onerror = () => URL.revokeObjectURL(url)
    img.src = url
    return true
  }

  /**
   * Standalone `<reportshq-report src="/api/reports/sales">` custom element.
   *
   * Renders a full interactive report (preset pills, tabs, refresh, 12-column
   * grid, cross-filtering, drill-through drawer, and CSV/XLSX downloads) with
   * one HTML tag.
   */
  if (typeof customElements !== 'undefined' && !customElements.get('reportshq-report')) {
    const TAG_MAP = {
      big_number: 'stacks-big-number',
      line: 'stacks-line-chart',
      area: 'stacks-line-chart',
      area_stacked: 'stacks-line-chart',
      bar: 'stacks-bar-chart',
      bar_stacked: 'stacks-bar-chart',
      bar_stacked_100: 'stacks-bar-chart',
      donut: 'stacks-donut-chart',
      table: 'stacks-table-chart',
      pivot: 'stacks-pivot-table',
      combo: 'stacks-combo-chart',
      funnel: 'stacks-funnel-chart',
      heatmap: 'stacks-heatmap-chart',
      note: 'stacks-text-block',
    }
    const PRESETS = [
      ['7d', '7d'],
      ['30d', '30d'],
      ['90d', '90d'],
      ['mtd', 'MTD'],
      ['qtd', 'QTD'],
      ['ytd', 'YTD'],
    ]

    class ReportsHQReportElement extends HTMLElement {
      constructor() {
        super()
        this._preset = ''
        this._tab = ''
        this._filters = {}
        this._payload = null
      }

      connectedCallback() {
        const inlineData = this.getAttribute('data')
        if (inlineData) {
          try {
            this._payload = JSON.parse(inlineData)
            this.render()
            return
          }
          catch {
            // Fall through to src fetch
          }
        }
        this.load(false)
      }

      async load(fresh) {
        const src = this.getAttribute('src')
        if (!src)
          return
        const url = new URL(src, window.location.href)
        if (this._preset)
          url.searchParams.set('preset', this._preset)
        if (fresh)
          url.searchParams.set('fresh', '1')
        for (const [k, v] of Object.entries(this._filters)) {
          if (v)
            url.searchParams.set(`filter.${k}`, String(v))
        }
        try {
          const res = await fetch(url.toString(), { credentials: 'same-origin' })
          if (!res.ok)
            throw new Error(`Could not load report (HTTP ${res.status}).`)
          this._payload = await res.json()
          this.render()
        }
        catch (err) {
          this.textContent = ''
          const p = document.createElement('p')
          p.setAttribute('role', 'status')
          p.textContent = err instanceof Error ? err.message : 'Could not load report.'
          this.appendChild(p)
        }
      }

      render() {
        const data = this._payload
        if (!data || !Array.isArray(data.blocks))
          return
        this.textContent = ''

        const bar = document.createElement('div')
        bar.className = 'rhq-embed-bar'

        // Preset pills
        const pills = document.createElement('div')
        pills.className = 'rhq-embed-pills'
        for (const [key, label] of PRESETS) {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'rhq-embed-pill'
          btn.textContent = label
          btn.setAttribute('aria-pressed', String(this._preset === key))
          btn.addEventListener('click', () => {
            this._preset = this._preset === key ? '' : key
            this.load(false)
          })
          pills.appendChild(btn)
        }

        // Active cross-filter chips
        for (const [k, v] of Object.entries(this._filters)) {
          const chip = document.createElement('button')
          chip.type = 'button'
          chip.className = 'rhq-embed-pill'
          chip.setAttribute('aria-pressed', 'true')
          chip.textContent = `${k}: ${v} x`
          chip.addEventListener('click', () => {
            delete this._filters[k]
            this.load(false)
          })
          pills.appendChild(chip)
        }
        bar.appendChild(pills)

        // Refresh button
        const actions = document.createElement('div')
        actions.className = 'rhq-embed-pills'
        if (this.getAttribute('src')) {
          const refresh = document.createElement('button')
          refresh.type = 'button'
          refresh.className = 'rhq-embed-pill'
          refresh.textContent = 'Refresh'
          refresh.addEventListener('click', () => this.load(true))
          actions.appendChild(refresh)
        }
        bar.appendChild(actions)
        this.appendChild(bar)

        // Tabs if blocks declare `tab`
        const tabs = Array.from(new Set(data.blocks.map(b => b.tab).filter(Boolean)))
        if (tabs.length > 1) {
          if (!this._tab || !tabs.includes(this._tab))
            this._tab = tabs[0]
          const tabBar = document.createElement('div')
          tabBar.className = 'rhq-embed-pills'
          tabBar.setAttribute('role', 'tablist')
          for (const tab of tabs) {
            const btn = document.createElement('button')
            btn.type = 'button'
            btn.className = 'rhq-embed-pill'
            btn.setAttribute('role', 'tab')
            btn.setAttribute('aria-pressed', String(this._tab === tab))
            btn.textContent = tab
            btn.addEventListener('click', () => {
              this._tab = tab
              this.render()
            })
            tabBar.appendChild(btn)
          }
          this.appendChild(tabBar)
        }

        const grid = document.createElement('div')
        grid.className = 'rhq-grid'
        const visibleBlocks = tabs.length > 1 ? data.blocks.filter(b => !b.tab || b.tab === this._tab) : data.blocks

        for (const block of visibleBlocks) {
          const cell = document.createElement('div')
          cell.className = 'rhq-cell'
          cell.style.gridColumn = `${(block.x || 0) + 1} / span ${block.w || 4}`
          cell.style.gridRow = `${(block.y || 0) + 1} / span ${block.h || 4}`

          const tag = TAG_MAP[block.kind] || 'stacks-text-block'
          const el = document.createElement(tag)
          if (block.id !== undefined)
            el.setAttribute('data-block-id', String(block.id))
          if (block.title)
            el.setAttribute('title', block.title)
          if (block.body)
            el.setAttribute('body', block.body)
          if (block.unit)
            el.setAttribute('unit', block.unit)
          if (block.currency)
            el.setAttribute('currency', block.currency)
          if (block.invert)
            el.setAttribute('invert', 'true')
          if (block.kind === 'area')
            el.setAttribute('variant', 'area')
          else if (block.kind === 'area_stacked')
            el.setAttribute('variant', 'area_stacked')
          else if (block.kind === 'bar_stacked')
            el.setAttribute('variant', 'stacked')
          else if (block.kind === 'bar_stacked_100')
            el.setAttribute('variant', 'stacked_100')
          if (block.kind !== 'note')
            el.setAttribute('result', JSON.stringify(block))

          el.addEventListener('rhq:select', (ev) => {
            const detail = ev.detail || {}
            const dimKey = block.queryMeta && block.queryMeta.dimensionKey
            const picked = detail.series || detail.label
            if (dimKey && picked && picked !== 'total' && this.getAttribute('src')) {
              this._filters[dimKey] = picked
              this.load(false)
            }
          })

          cell.appendChild(el)
          grid.appendChild(cell)
        }

        this.appendChild(grid)
      }
    }

    customElements.define('reportshq-report', ReportsHQReportElement)
  }
})()

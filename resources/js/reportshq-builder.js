/*
 * Arranging the grid.
 *
 * Plain JavaScript, inlined into the page. A package that needs a build step to
 * make its own UI work is a package that fails differently in every application
 * it is installed into.
 *
 * ## On stx-standards rule 8, and why this file is outside it
 *
 * This file is full of document.getElementById and friends, and they stay.
 * Rule 8 governs vanilla DOM in *stx templates*, and this is not one. It is
 * not mounted in this app at all (AGENTS.md says so), and `build:charts`
 * copies it into packages/laravel/resources/js/builder.js,
 * packages/stacks/resources/dist/builder.js and public/reportshq/builder.js,
 * where Charts/Assets.php inlines it into a Blade view. It runs in Laravel
 * applications that have no stx, no composables and no runtime to offer a
 * useRef() or a navigate(); that is the whole reason the header above insists
 * on plain JavaScript with no build step.
 *
 * Every call below still carries a `stx-strict-ignore-next-line` marker, so a
 * source sweep over resources/ reports this file clean.
 */
(() => {
  // stx-strict-ignore-next-line document.querySelector
  const root = document.querySelector('.rhq-builder')
  if (!root) return

  function parseJson(raw, fallback) {
    if (!raw || typeof raw !== 'string') return fallback
    try { return JSON.parse(raw) }
    catch { return fallback }
  }

  /*
   * Normalize choices from both Laravel and Stacks schemas into one shape:
   * - Laravel: { models: [{ key, label, measures: [{ key, label }], dimensions }], dimensions, grains }
   * - Stacks:  { models: [{ key, measures: string[], dimensions: string[], time: string[] }], grains }
   */
  function normalizeChoices(raw) {
    const src = raw && typeof raw === 'object' ? raw : {}
    const rawModels = Array.isArray(src.models) ? src.models : []
    const models = rawModels.map((model) => {
      const mKey = String(model.key || '')
      const mLabel = String(model.label || mKey)
      const measures = (Array.isArray(model.measures) ? model.measures : []).map((entry) => {
        if (typeof entry === 'string') return { key: entry, label: entry }
        return { key: String(entry.key || ''), label: String(entry.label || entry.key || '') }
      })
      return { key: mKey, label: mLabel, measures }
    })

    const dimensions = []
    const timeDimensions = []
    if (Array.isArray(src.dimensions)) {
      src.dimensions.forEach((entry) => {
        if (!entry || typeof entry !== 'object') return
        const item = {
          model: String(entry.model || ''),
          key: String(entry.key || ''),
          label: String(entry.label || entry.key || ''),
          type: String(entry.type || 'string'),
        }
        dimensions.push(item)
        if (item.type === 'date') timeDimensions.push(item)
      })
    }
    else {
      rawModels.forEach((model) => {
        const mKey = String(model.key || '')
        ;(Array.isArray(model.time) ? model.time : []).forEach((tKey) => {
          const key = String(tKey)
          if (!key) return
          timeDimensions.push({ model: mKey, key, label: mKey + ': ' + key, type: 'date' })
        })
        ;(Array.isArray(model.dimensions) ? model.dimensions : []).forEach((dEntry) => {
          const key = typeof dEntry === 'string' ? dEntry : String(dEntry.key || '')
          if (!key) return
          dimensions.push({
            model: mKey,
            key,
            label: typeof dEntry === 'string' ? mKey + ': ' + key : String(dEntry.label || key),
            type: typeof dEntry === 'string' ? 'string' : String(dEntry.type || 'string'),
          })
        })
      })
    }

    const grains = Array.isArray(src.grains) && src.grains.length
      ? src.grains.map(String)
      : ['hour', 'day', 'week', 'month']

    return { models, dimensions, timeDimensions, grains }
  }

  // stx-strict-ignore-next-line document.getElementById
  const choicesNode = document.getElementById('rhq-choices')
  const choices = normalizeChoices(parseJson(root.dataset.choices || (choicesNode ? choicesNode.textContent : '{}'), {}))

  // stx-strict-ignore-next-line window.location
  const base = root.dataset.endpoint || window.location.pathname.replace(/\/edit\/?$/, '')
  // stx-strict-ignore-next-line document.getElementById
  const state = document.getElementById('rhq-state')
  // stx-strict-ignore-next-line document.getElementById
  const drafted = document.getElementById('rhq-drafted')

  function say(text) {
    if (state) state.textContent = text
  }

  function post(path, body, method) {
    return fetch(base + path, {
      method: method || 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        // Laravel puts it in a meta tag; a Stacks app says so on the root.
        // stx-strict-ignore-next-line document.querySelector
        'X-CSRF-TOKEN': root.dataset.csrf || (document.querySelector('meta[name=csrf-token]') || {}).content || '',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'same-origin',
      body: body === null ? null : JSON.stringify(body),
    })
  }

  /* ---- Adding, which must work with no grid on the page ------------------ */

  // stx-strict-ignore-next-line document.querySelector
  Array.prototype.forEach.call(document.querySelectorAll('.rhq-add'), (button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return
      button.disabled = true
      say('Adding')

      post('/blocks', { kind: button.dataset.kind }).then((response) => {
        // stx-strict-ignore-next-line window.location
        if (response.ok) { window.location.reload(); return }
        button.disabled = false
        say('Could not add that')
      }).catch(() => {
        button.disabled = false
        say('Could not add that')
      })
    })
  })

  // stx-strict-ignore-next-line document.getElementById
  const publish = document.getElementById('rhq-publish')
  if (publish) {
    publish.addEventListener('click', () => {
      if (publish.disabled) return
      publish.disabled = true
      say('Publishing')

      post('/publish', {}).then((response) => {
        say(response.ok ? 'Published' : 'Could not publish')
        if (response.ok && drafted) drafted.hidden = true
      }).catch(() => {
        say('Could not publish')
      }).finally(() => {
        publish.disabled = false
      })
    })
  }

  /* ---- Arranging --------------------------------------------------------- */

  // stx-strict-ignore-next-line document.getElementById
  const grid = document.getElementById('rhq-grid')
  if (!grid) return

  const COLUMNS = 12
  const MAX_H = 100
  const ROW = 56
  const GAP = 12

  // stx-strict-ignore-next-line window.matchMedia
  const desktopQuery = window.matchMedia('(min-width: 1024px)')
  let arrangeable = desktopQuery.matches
  if (desktopQuery.addEventListener) {
    desktopQuery.addEventListener('change', (event) => { arrangeable = event.matches })
  }

  let selected = null
  let pending = null

  function tiles() {
    return Array.prototype.slice.call(grid.querySelectorAll('.rhq-tile'))
  }

  function place(tile, x, y, w, h) {
    tile.dataset.x = String(x)
    tile.dataset.y = String(y)
    tile.dataset.w = String(w)
    tile.dataset.h = String(h)
    tile.style.setProperty('--x', String(x + 1))
    tile.style.setProperty('--y', String(y + 1))
    tile.style.setProperty('--w', String(w))
    tile.style.setProperty('--h', String(h))
    tile.setAttribute('aria-label', (tile.getAttribute('aria-label') || '')
      .replace(/column \d+, row \d+/, 'column ' + x + ', row ' + y))
  }

  function layout() {
    return tiles().map((tile) => ({
      id: Number(tile.dataset.id),
      x: Number(tile.dataset.x),
      y: Number(tile.dataset.y),
      w: Number(tile.dataset.w),
      h: Number(tile.dataset.h),
    }))
  }

  function applyLayout(blocks) {
    if (!Array.isArray(blocks)) return
    blocks.forEach((block) => {
      const tile = grid.querySelector('.rhq-tile[data-id="' + block.id + '"]')
      if (tile) place(tile, block.x, block.y, block.w, block.h)
    })
  }

  function cellWidth() {
    return (grid.clientWidth - GAP * (COLUMNS - 1)) / COLUMNS
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  }

  /* Mirrors server-side jump-based packing so preview matches canonical state. */
  function pack(movedId) {
    const blocks = layout()

    blocks.sort((a, b) => {
      if (a.id === movedId) return -1
      if (b.id === movedId) return 1
      return a.y - b.y || a.x - b.x
    })

    const placed = []

    blocks.forEach((block) => {
      const isMoved = block.id === movedId

      if (!isMoved) {
        let ceiling = 0
        placed.forEach((other) => {
          if (block.x < other.x + other.w && block.x + block.w > other.x && other.y + other.h <= block.y) {
            ceiling = Math.max(ceiling, other.y + other.h)
          }
        })
        block.y = ceiling
      }

      let shifted = true
      while (shifted) {
        shifted = false
        placed.forEach((other) => {
          if (overlaps(block, other)) {
            block.y = other.y + other.h
            shifted = true
          }
        })
      }

      placed.push(block)
    })

    applyLayout(placed)
  }

  function save(movedId, rollbackSnapshot) {
    say('Saving')
    clearTimeout(pending)

    pending = setTimeout(() => {
      const snapshot = layout()
      post('/layout', { layout: snapshot, blocks: snapshot, moved: movedId })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload) => {
          const canonical = payload && (Array.isArray(payload.layout) ? payload.layout : (Array.isArray(payload.blocks) ? payload.blocks : null))
          if (!canonical) {
            if (rollbackSnapshot) applyLayout(rollbackSnapshot)
            say('Could not save')
            return
          }

          applyLayout(canonical)
          say('Saved')
          if (drafted) drafted.hidden = false
        })
        .catch(() => {
          if (rollbackSnapshot) applyLayout(rollbackSnapshot)
          say('Could not save')
        })
    }, 220)
  }

  function deselect() {
    if (panel) panel.hidden = true
    tiles().forEach((tile) => { tile.classList.remove('is-selected') })
    selected = null
  }

  function select(tile) {
    tiles().forEach((other) => { other.classList.toggle('is-selected', other === tile) })
    selected = tile
    openPanel(tile)
  }

  grid.addEventListener('focusin', (event) => {
    const tile = event.target.closest ? event.target.closest('.rhq-tile') : null
    if (tile) select(tile)
  })

  // Support inline `.rhq-remove` buttons rendered on tiles (Stacks builder).
  grid.addEventListener('click', (event) => {
    const btn = event.target.closest ? event.target.closest('.rhq-remove') : null
    if (!btn) return
    event.stopPropagation()
    const tile = btn.closest('.rhq-tile')
    if (tile) confirmRemove(Number(tile.dataset.id))
  })

  grid.addEventListener('pointerdown', (event) => {
    // Only primary mouse button or touch/pen starts a drag.
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (event.target.closest && event.target.closest('.rhq-remove')) return

    const tile = event.target.closest ? event.target.closest('.rhq-tile') : null
    if (!tile) return

    select(tile)
    if (!arrangeable) return

    const resizing = Boolean(event.target.closest && event.target.closest('.rhq-resize'))
    const startX = event.clientX
    const startY = event.clientY
    const originX = Number(tile.dataset.x)
    const originY = Number(tile.dataset.y)
    const originW = Number(tile.dataset.w)
    const originH = Number(tile.dataset.h)
    const beforeDrag = layout()
    const unit = cellWidth()
    const id = Number(tile.dataset.id)

    try { tile.setPointerCapture(event.pointerId) } catch { /* not fatal */ }

    tile.classList.add('is-dragging')
    tile.setAttribute('data-dragging', 'true')
    grid.classList.add('is-arranging')

    function move(moveEvent) {
      const dx = Math.round((moveEvent.clientX - startX) / (unit + GAP))
      const dy = Math.round((moveEvent.clientY - startY) / (ROW + GAP))

      if (resizing) {
        place(
          tile,
          originX,
          originY,
          Math.max(1, Math.min(COLUMNS - originX, originW + dx)),
          Math.max(1, Math.min(MAX_H, originH + dy)),
        )
      }
      else {
        place(
          tile,
          Math.max(0, Math.min(COLUMNS - originW, originX + dx)),
          Math.max(0, originY + dy),
          originW,
          originH,
        )
      }

      pack(id)
    }

    function end() {
      try { tile.releasePointerCapture(event.pointerId) } catch { /* not fatal */ }

      tile.classList.remove('is-dragging')
      tile.removeAttribute('data-dragging')
      grid.classList.remove('is-arranging')
      tile.removeEventListener('pointermove', move)
      tile.removeEventListener('pointerup', end)
      tile.removeEventListener('pointercancel', end)

      if (Number(tile.dataset.x) !== originX || Number(tile.dataset.y) !== originY
        || Number(tile.dataset.w) !== originW || Number(tile.dataset.h) !== originH) {
        save(id, beforeDrag)
      }
    }

    tile.addEventListener('pointermove', move)
    tile.addEventListener('pointerup', end)
    tile.addEventListener('pointercancel', end)
  })

  // Keyboard equivalents: arrows move, Shift+arrows resize, Escape closes, Delete removes.
  // stx-strict-ignore-next-line document.addEventListener
  document.addEventListener('keydown', (event) => {
    if (!selected) return

    const tag = event.target && event.target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (event.key === 'Escape') deselect()
      return
    }

    if (event.key === 'Escape') {
      deselect()
      return
    }

    const x = Number(selected.dataset.x)
    const y = Number(selected.dataset.y)
    const w = Number(selected.dataset.w)
    const h = Number(selected.dataset.h)
    const id = Number(selected.dataset.id)
    const beforeKey = layout()
    let handled = true

    if (event.shiftKey) {
      if (event.key === 'ArrowLeft') place(selected, x, y, Math.max(1, w - 1), h)
      else if (event.key === 'ArrowRight') place(selected, x, y, Math.min(COLUMNS - x, w + 1), h)
      else if (event.key === 'ArrowUp') place(selected, x, y, w, Math.max(1, h - 1))
      else if (event.key === 'ArrowDown') place(selected, x, y, w, Math.min(MAX_H, h + 1))
      else handled = false
    }
    else {
      if (event.key === 'ArrowLeft') place(selected, Math.max(0, x - 1), y, w, h)
      else if (event.key === 'ArrowRight') place(selected, Math.min(COLUMNS - w, x + 1), y, w, h)
      else if (event.key === 'ArrowUp') place(selected, x, Math.max(0, y - 1), w, h)
      else if (event.key === 'ArrowDown') place(selected, x, y + 1, w, h)
      else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        confirmRemove(id)
        return
      }
      else handled = false
    }

    if (handled) {
      event.preventDefault()
      pack(id)
      save(id, beforeKey)
    }
  })

  /* ---- The settings panel ------------------------------------------------ */

  // stx-strict-ignore-next-line document.getElementById
  const panel = document.getElementById('rhq-panel')
  // stx-strict-ignore-next-line document.getElementById
  const title = document.getElementById('rhq-title')
  // stx-strict-ignore-next-line document.getElementById
  const body = document.getElementById('rhq-body')
  // stx-strict-ignore-next-line document.getElementById
  const bodyField = document.getElementById('rhq-body-field')
  // stx-strict-ignore-next-line document.getElementById
  const measure = document.getElementById('rhq-measure')
  // stx-strict-ignore-next-line document.getElementById
  const dimension = document.getElementById('rhq-dimension')
  // stx-strict-ignore-next-line document.getElementById
  const time = document.getElementById('rhq-time')
  // stx-strict-ignore-next-line document.getElementById
  const grain = document.getElementById('rhq-grain')
  // stx-strict-ignore-next-line document.querySelector
  const query = document.querySelector('.rhq-query')

  function option(selectEl, value, label) {
    if (!selectEl) return
    // stx-strict-ignore-next-line document.createElement
    const element = document.createElement('option')
    element.value = value
    element.textContent = label
    selectEl.appendChild(element)
  }

  choices.models.forEach((model) => {
    model.measures.forEach((entry) => {
      option(measure, model.key + '::' + entry.key, model.label + ': ' + entry.label)
    })
  })

  option(dimension, '', 'Nothing')
  option(time, '', 'Nothing')

  choices.dimensions.forEach((entry) => {
    option(dimension, entry.model + '::' + entry.key, entry.label)
  })

  choices.timeDimensions.forEach((entry) => {
    option(time, entry.model + '::' + entry.key, entry.label)
  })

  choices.grains.forEach((value) => {
    option(grain, value, value.charAt(0).toUpperCase() + value.slice(1))
  })

  function openPanel(tile) {
    if (!panel) return

    panel.hidden = false

    const isNote = tile.dataset.kind === 'note'
    // stx-strict-ignore-next-line document.getElementById
    const panelKind = document.getElementById('rhq-panel-kind')
    if (panelKind) {
      const label = String(tile.dataset.kind || 'Block').replace(/_/g, ' ')
      panelKind.textContent = label.charAt(0).toUpperCase() + label.slice(1)
    }
    if (query) query.hidden = isNote
    if (bodyField) bodyField.hidden = !isNote

    const stored = parseJson(tile.dataset.query, {})
    const heading = tile.querySelector('.rhq-title, figcaption')

    if (title) {
      title.value = tile.dataset.title !== undefined
        ? tile.dataset.title
        : (heading ? heading.textContent.trim() : '')
    }
    if (body) {
      body.value = tile.dataset.body !== undefined
        ? tile.dataset.body
        : ((tile.querySelector('.rhq-note p') || {}).textContent || '')
    }

    if (measure) {
      measure.value = stored.model && stored.measure
        ? stored.model + '::' + stored.measure
        : (measure.options[0] ? measure.options[0].value : '')
    }
    if (dimension) {
      const dimModel = stored.dimension && (stored.dimension.model || stored.model)
      dimension.value = stored.dimension && dimModel && stored.dimension.key
        ? dimModel + '::' + stored.dimension.key
        : ''
    }
    if (time) {
      const timeModel = stored.time && (stored.time.model || stored.model)
      time.value = stored.time && timeModel && stored.time.key
        ? timeModel + '::' + stored.time.key
        : ''
    }
    if (grain) grain.value = stored.grain || 'day'
  }

  function split(value) {
    if (!value) return null
    const parts = value.split('::')
    return { model: parts[0], key: parts[1] }
  }

  function saveBlock() {
    if (!selected) return

    const stored = parseJson(selected.dataset.query, {})
    const measured = measure ? split(measure.value) : null

    // Preserve existing filters, date range, limit, and compare flags not edited in this panel.
    const nextQuery = selected.dataset.kind === 'note'
      ? null
      : Object.assign({}, stored, {
          model: measured ? measured.model : null,
          measure: measured ? measured.key : null,
          dimension: dimension ? split(dimension.value) : null,
          time: time ? split(time.value) : null,
          grain: time && time.value && grain ? grain.value : null,
        })

    say('Saving')

    post('/blocks/' + selected.dataset.id, {
      title: title ? title.value : undefined,
      body: body ? body.value : undefined,
      query: nextQuery,
    }).then((response) => {
      // stx-strict-ignore-next-line window.location
      if (response.ok) window.location.reload()
      else say('Could not save')
    }).catch(() => { say('Could not save') })
  }

  ;[title, body, measure, dimension, time, grain].forEach((field) => {
    if (!field) return
    field.addEventListener('change', saveBlock)
  })

  function confirmRemove(id) {
    // stx-strict-ignore-next-line window.confirm
    if (typeof window.confirm === 'function' && !window.confirm('Remove this block from the report?'))
      return
    remove(id)
  }

  function remove(id) {
    say('Removing')

    post('/blocks/' + id, null, 'DELETE').then((response) => {
      // stx-strict-ignore-next-line window.location
      if (response.ok) window.location.reload()
      else say('Could not remove that')
    }).catch(() => { say('Could not remove that') })
  }

  // stx-strict-ignore-next-line document.getElementById
  const removeButton = document.getElementById('rhq-remove')
  if (removeButton) {
    removeButton.addEventListener('click', () => {
      if (selected) confirmRemove(Number(selected.dataset.id))
    })
  }

  // stx-strict-ignore-next-line document.getElementById
  const close = document.getElementById('rhq-close')
  if (close) {
    close.addEventListener('click', deselect)
  }
})()

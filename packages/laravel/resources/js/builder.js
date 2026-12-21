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
   * - Stacks:  { models: [{ key, measures: string[], dimensions: string[], time: string[], relations }], grains }
   */
  function normalizeChoices(raw) {
    const src = raw && typeof raw === 'object' ? raw : {}
    const rawModels = Array.isArray(src.models) ? src.models : []
    const multiModel = rawModels.length > 1
    const modelLabels = Object.create(null)
    const modelRelations = Object.create(null)
    const tableToModels = Object.create(null)

    const models = rawModels.map((model) => {
      const mKey = String(model.key || '')
      const mLabel = String(model.label || mKey)
      modelLabels[mKey] = mLabel
      const measures = (Array.isArray(model.measures) ? model.measures : []).map((entry) => {
        if (typeof entry === 'string') return { key: entry, label: entry }
        return { key: String(entry.key || ''), label: String(entry.label || entry.key || '') }
      })
      if (Array.isArray(model.relations)) {
        modelRelations[mKey] = model.relations.filter(r => r && !r.fansOut)
      }
      if (model.table) {
        tableToModels[model.table] = tableToModels[model.table] || []
        tableToModels[model.table].push(mKey)
      }
      return { key: mKey, label: mLabel, measures }
    })

    const dimensions = []
    const timeDimensions = []
    if (Array.isArray(src.dimensions)) {
      src.dimensions.forEach((entry) => {
        if (!entry || typeof entry !== 'object') return
        const mKey = String(entry.model || '')
        const baseLabel = String(entry.label || entry.key || '')
        const label = multiModel && mKey && !baseLabel.includes(':')
          ? (modelLabels[mKey] || mKey) + ': ' + baseLabel
          : baseLabel
        const item = {
          model: mKey,
          key: String(entry.key || ''),
          label,
          type: String(entry.type || 'string'),
        }
        dimensions.push(item)
        if (item.type === 'date') timeDimensions.push(item)
      })
    }
    else {
      rawModels.forEach((model) => {
        const mKey = String(model.key || '')
        const mLabel = modelLabels[mKey] || mKey
        ;(Array.isArray(model.time) ? model.time : []).forEach((tKey) => {
          const key = String(tKey)
          if (!key) return
          timeDimensions.push({
            model: mKey,
            key,
            label: multiModel ? mLabel + ': ' + key : key,
            type: 'date',
          })
        })
        ;(Array.isArray(model.dimensions) ? model.dimensions : []).forEach((dEntry) => {
          const key = typeof dEntry === 'string' ? dEntry : String(dEntry.key || '')
          if (!key) return
          const baseLabel = typeof dEntry === 'string' ? key : String(dEntry.label || key)
          dimensions.push({
            model: mKey,
            key,
            label: multiModel ? mLabel + ': ' + baseLabel : baseLabel,
            type: typeof dEntry === 'string' ? 'string' : String(dEntry.type || 'string'),
          })
        })
      })
    }

    const grains = Array.isArray(src.grains) && src.grains.length
      ? src.grains.map(String)
      : ['hour', 'day', 'week', 'month']

    return { models, dimensions, timeDimensions, grains, modelRelations, tableToModels }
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

  function markDraft() {
    if (!drafted) return
    if (!drafted.textContent || !drafted.textContent.trim()) drafted.textContent = 'draft'
    drafted.hidden = false
  }

  function readErrorMessage(response, fallback) {
    return response.json()
      .then((payload) => {
        if (payload && typeof payload.message === 'string' && payload.message.trim())
          return payload.message
        if (payload && typeof payload.error === 'string' && payload.error.trim())
          return payload.error
        return fallback
      })
      .catch(() => fallback)
  }

  function post(path, body, method) {
    const headers = {
      'Accept': 'application/json',
      // Laravel puts it in a meta tag; a Stacks app says so on the root.
      // stx-strict-ignore-next-line document.querySelector
      'X-CSRF-TOKEN': root.dataset.csrf || (document.querySelector('meta[name=csrf-token]') || {}).content || '',
      'X-Requested-With': 'XMLHttpRequest',
    }
    if (body !== null && body !== undefined) {
      headers['Content-Type'] = 'application/json'
    }
    return fetch(base + path, {
      method: method || 'POST',
      headers,
      credentials: 'same-origin',
      body: body === null || body === undefined ? null : JSON.stringify(body),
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
        return readErrorMessage(response, 'Could not add that').then(say)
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
        if (response.ok) {
          say('Published')
          if (drafted) drafted.hidden = true
          return
        }
        return readErrorMessage(response, 'Could not publish').then(say)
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
  const MAX_H = 12
  const ROW = 56
  const GAP = 12

  // stx-strict-ignore-next-line window.matchMedia
  const desktopQuery = window.matchMedia('(min-width: 1024px)')
  let arrangeable = desktopQuery.matches
  if (desktopQuery.addEventListener) {
    desktopQuery.addEventListener('change', (event) => { arrangeable = event.matches })
  }

  let selected = null
  let editingBlockId = null
  let panelDirty = false
  let pending = null
  let saveSeq = 0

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
    const baseLabel = (tile.getAttribute('aria-label') || tile.dataset.title || tile.dataset.kind || 'Block')
      .replace(/,\s*column \d+,\s*row \d+(?:,\s*\d+\s*by\s*\d+)?$/, '')
    tile.setAttribute('aria-label', baseLabel + ', column ' + x + ', row ' + y + ', ' + w + ' by ' + h)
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

  let lastConfirmedLayout = layout()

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

  function save(movedId) {
    say('Saving')
    clearTimeout(pending)
    const seq = ++saveSeq

    pending = setTimeout(() => {
      const snapshot = layout()
      post('/layout', { layout: snapshot, blocks: snapshot, moved: movedId })
        .then((response) => {
          if (!response.ok) {
            return readErrorMessage(response, 'Could not save').then((msg) => ({ ok: false, msg }))
          }
          return response.json().then((payload) => ({ ok: true, payload }))
        })
        .then((result) => {
          // Discard out-of-order responses from earlier saves.
          if (seq !== saveSeq) return

          const payload = result && result.ok ? result.payload : null
          const canonical = payload && (Array.isArray(payload.layout) ? payload.layout : (Array.isArray(payload.blocks) ? payload.blocks : null))
          if (!canonical) {
            applyLayout(lastConfirmedLayout)
            say((result && result.msg) || 'Could not save')
            return
          }

          lastConfirmedLayout = canonical
          applyLayout(canonical)
          say('Saved')
          markDraft()
        })
        .catch(() => {
          if (seq !== saveSeq) return
          applyLayout(lastConfirmedLayout)
          say('Could not save')
        })
    }, 220)
  }

  function deselect() {
    if (panelDirty && selected) saveBlockFor(selected)
    if (panel) panel.hidden = true
    tiles().forEach((tile) => { tile.classList.remove('is-selected') })
    selected = null
    editingBlockId = null
    panelDirty = false
  }

  function select(tile) {
    if (selected && selected !== tile && panelDirty) {
      saveBlockFor(selected)
    }
    tiles().forEach((other) => { other.classList.toggle('is-selected', other === tile) })
    selected = tile
    openPanel(tile)
  }

  grid.addEventListener('focusin', (event) => {
    const tile = event.target.closest ? event.target.closest('.rhq-tile') : null
    if (tile && tile !== selected) select(tile)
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

    function cleanup() {
      try { tile.releasePointerCapture(event.pointerId) } catch { /* not fatal */ }

      tile.classList.remove('is-dragging')
      tile.removeAttribute('data-dragging')
      grid.classList.remove('is-arranging')
      tile.removeEventListener('pointermove', move)
      tile.removeEventListener('pointerup', end)
      tile.removeEventListener('pointercancel', cancel)
    }

    function end() {
      cleanup()
      if (Number(tile.dataset.x) !== originX || Number(tile.dataset.y) !== originY
        || Number(tile.dataset.w) !== originW || Number(tile.dataset.h) !== originH) {
        save(id)
      }
    }

    function cancel() {
      cleanup()
      applyLayout(beforeDrag)
    }

    tile.addEventListener('pointermove', move)
    tile.addEventListener('pointerup', end)
    tile.addEventListener('pointercancel', cancel)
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

    // Only intercept grid shortcuts when focus is actually inside the grid.
    // stx-strict-ignore-next-line document.activeElement
    if (!grid.contains(document.activeElement)) return

    const id = Number(selected.dataset.id)

    if (!event.shiftKey && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault()
      confirmRemove(id)
      return
    }

    if (!arrangeable) return

    const x = Number(selected.dataset.x)
    const y = Number(selected.dataset.y)
    const w = Number(selected.dataset.w)
    const h = Number(selected.dataset.h)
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
      else handled = false
    }

    if (handled) {
      event.preventDefault()
      pack(id)
      save(id)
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
  const dimension2 = document.getElementById('rhq-dimension2')
  // stx-strict-ignore-next-line document.getElementById
  const dimension2Field = document.getElementById('rhq-dimension2-field')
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

  function populateMeasures(selectedValue) {
    if (!measure) return
    measure.textContent = ''
    let matched = false
    choices.models.forEach((model) => {
      model.measures.forEach((entry) => {
        const val = model.key + '::' + entry.key
        if (val === selectedValue) matched = true
        option(measure, val, model.label + ': ' + entry.label)
      })
    })
    if (selectedValue && !matched) {
      option(measure, selectedValue, selectedValue.replace('::', ': ') + ' (removed)')
    }
    measure.value = selectedValue || (measure.options[0] ? measure.options[0].value : '')
  }

  function populateDimensionsAndTime(modelKey, selectedDim, selectedTime, selectedDim2) {
    const allowedModels = new Set([modelKey])
    const rels = choices.modelRelations[modelKey]
    if (Array.isArray(rels)) {
      rels.forEach((rel) => {
        if (Array.isArray(rel.models)) {
          rel.models.forEach(t => allowedModels.add(t))
        }
        if (rel.target) {
          allowedModels.add(String(rel.target))
        }
        if (rel.table) {
          const targets = choices.tableToModels[rel.table] || []
          targets.forEach(t => allowedModels.add(t))
        }
      })
    }
    const filterByModel = Boolean(modelKey && choices.models.length > 1 && Array.isArray(rels))

    function fillDimensionSelect(selectEl, chosenVal) {
      if (!selectEl) return
      selectEl.textContent = ''
      option(selectEl, '', 'Nothing')
      let matched = !chosenVal
      choices.dimensions.forEach((entry) => {
        if (filterByModel && !allowedModels.has(entry.model)) return
        const val = entry.model + '::' + entry.key
        if (val === chosenVal) matched = true
        option(selectEl, val, entry.label)
      })
      if (chosenVal && !matched) {
        option(selectEl, chosenVal, chosenVal.replace('::', ': '))
      }
      selectEl.value = chosenVal || ''
    }

    fillDimensionSelect(dimension, selectedDim)
    fillDimensionSelect(dimension2, selectedDim2 || '')

    if (time) {
      time.textContent = ''
      option(time, '', 'Nothing')
      let timeMatched = !selectedTime
      choices.timeDimensions.forEach((entry) => {
        if (modelKey && entry.model && entry.model !== modelKey) return
        const val = entry.model + '::' + entry.key
        if (val === selectedTime) timeMatched = true
        option(time, val, entry.label)
      })
      if (selectedTime && !timeMatched) {
        option(time, selectedTime, selectedTime.replace('::', ': '))
      }
      time.value = selectedTime || ''
    }
  }

  choices.grains.forEach((value) => {
    const pretty = value.replace(/_/g, ' ')
    option(grain, value, pretty.charAt(0).toUpperCase() + pretty.slice(1))
  })

  // Optional extended block controls (unit, currency, compare, sort, limit, other, cumulative, rolling, goal, save).
  // stx-strict-ignore-next-line document.getElementById
  const grainField = document.getElementById('rhq-grain-field')
  // stx-strict-ignore-next-line document.getElementById
  const unitSelect = document.getElementById('rhq-unit')
  // stx-strict-ignore-next-line document.getElementById
  const currencyInput = document.getElementById('rhq-currency')
  // stx-strict-ignore-next-line document.getElementById
  const compareInput = document.getElementById('rhq-compare')
  // stx-strict-ignore-next-line document.getElementById
  const sortSelect = document.getElementById('rhq-sort')
  // stx-strict-ignore-next-line document.getElementById
  const limitInput = document.getElementById('rhq-limit')
  // stx-strict-ignore-next-line document.getElementById
  const otherInput = document.getElementById('rhq-other')
  // stx-strict-ignore-next-line document.getElementById
  const cumulativeInput = document.getElementById('rhq-cumulative')
  // stx-strict-ignore-next-line document.getElementById
  const rollingInput = document.getElementById('rhq-rolling')
  // stx-strict-ignore-next-line document.getElementById
  const goalInput = document.getElementById('rhq-goal')
  // stx-strict-ignore-next-line document.getElementById
  const goalLabelInput = document.getElementById('rhq-goal-label')
  // stx-strict-ignore-next-line document.getElementById
  const saveBtn = document.getElementById('rhq-save')

  function syncGrainField() {
    if (!grainField) return
    grainField.hidden = !(time && time.value)
  }

  function rememberSelection(id) {
    try {
      if (id) sessionStorage.setItem('rhq:selectedBlock', String(id))
      else sessionStorage.removeItem('rhq:selectedBlock')
    }
    catch {}
  }

  function openPanel(tile) {
    if (!panel) return

    panel.hidden = false
    editingBlockId = tile.dataset.id
    panelDirty = false
    rememberSelection(editingBlockId)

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

    const measureVal = stored.model && stored.measure ? stored.model + '::' + stored.measure : ''
    populateMeasures(measureVal)

    const activeMeasured = measure ? split(measure.value) : null
    const activeModel = (activeMeasured && activeMeasured.model) || stored.model || ''
    const dimModel = stored.dimension && (stored.dimension.model || stored.model)
    const dimVal = stored.dimension && dimModel && stored.dimension.key ? dimModel + '::' + stored.dimension.key : ''
    const dim2Model = stored.secondaryDimension && (stored.secondaryDimension.model || stored.model)
    const dim2Val = stored.secondaryDimension && dim2Model && stored.secondaryDimension.key
      ? dim2Model + '::' + stored.secondaryDimension.key
      : ''
    const timeModel = stored.time && (stored.time.model || stored.model)
    const timeVal = stored.time && timeModel && stored.time.key ? timeModel + '::' + stored.time.key : ''

    populateDimensionsAndTime(activeModel, dimVal, timeVal, dim2Val)
    if (dimension2Field) dimension2Field.hidden = tile.dataset.kind !== 'pivot'
    if (grain) grain.value = stored.grain || 'day'
    syncGrainField()
    if (unitSelect) unitSelect.value = tile.dataset.unit || 'number'
    if (currencyInput) currencyInput.value = tile.dataset.currency || 'USD'
    if (compareInput) {
      if (compareInput.tagName === 'SELECT') {
        compareInput.value = stored.compare === true
          ? 'previous'
          : (typeof stored.compare === 'string' ? stored.compare : '')
      }
      else {
        compareInput.checked = Boolean(stored.compare)
      }
    }
    if (sortSelect) sortSelect.value = typeof stored.sort === 'string' ? stored.sort : ''
    if (limitInput) limitInput.value = stored.limit ? String(stored.limit) : ''
    if (otherInput) otherInput.checked = Boolean(stored.otherBucket)
    if (cumulativeInput) cumulativeInput.checked = Boolean(stored.cumulative)
    if (rollingInput) rollingInput.value = stored.rollingWindow ? String(stored.rollingWindow) : ''
    const parsedGoal = parseJson(tile.dataset.goal, null)
    if (goalInput) goalInput.value = parsedGoal && typeof parsedGoal.value === 'number' ? String(parsedGoal.value) : ''
    if (goalLabelInput) goalLabelInput.value = parsedGoal && typeof parsedGoal.label === 'string' ? parsedGoal.label : ''
  }

  function split(value) {
    if (!value) return null
    const parts = value.split('::')
    return { model: parts[0], key: parts[1] }
  }

  function saveBlockFor(targetTile) {
    if (!targetTile || targetTile.dataset.id !== editingBlockId) return
    panelDirty = false

    const isNote = targetTile.dataset.kind === 'note'
    const stored = parseJson(targetTile.dataset.query, {})
    const measured = measure ? split(measure.value) : null
    const modelChanged = Boolean(measured && stored.model && measured.model !== stored.model)

    const payload = {
      title: title ? title.value : undefined,
    }

    if (isNote) {
      if (body) payload.body = body.value
    }
    else {
      // Preserve existing filters, date range, limit, and relation unless the model changed.
      const baseQuery = Object.assign({}, stored)
      if (modelChanged) {
        delete baseQuery.filters
      }
      const nextDim = dimension ? split(dimension.value) : null
      if (
        nextDim
        && stored.dimension
        && stored.dimension.relation
        && (stored.dimension.model || stored.model) === nextDim.model
        && stored.dimension.key === nextDim.key
      ) {
        nextDim.relation = stored.dimension.relation
      }
      const nextDim2 = dimension2 && targetTile.dataset.kind === 'pivot' ? split(dimension2.value) : null
      const nextQuery = Object.assign(baseQuery, {
        model: measured ? measured.model : (stored.model || null),
        measure: measured ? measured.key : (stored.measure || null),
        dimension: nextDim,
        secondaryDimension: nextDim2,
        time: time ? split(time.value) : null,
        grain: time && time.value && grain ? grain.value : null,
      })
      if (compareInput) {
        if (compareInput.tagName === 'SELECT') {
          nextQuery.compare = compareInput.value ? compareInput.value : false
        }
        else {
          nextQuery.compare = Boolean(compareInput.checked)
        }
      }
      if (sortSelect) {
        if (sortSelect.value) nextQuery.sort = sortSelect.value
        else delete nextQuery.sort
      }
      if (limitInput) {
        const parsedLimit = Number(limitInput.value)
        if (limitInput.value && Number.isFinite(parsedLimit) && parsedLimit >= 1)
          nextQuery.limit = Math.floor(parsedLimit)
        else
          delete nextQuery.limit
      }
      if (otherInput) {
        if (otherInput.checked) nextQuery.otherBucket = true
        else delete nextQuery.otherBucket
      }
      if (cumulativeInput) {
        if (cumulativeInput.checked) nextQuery.cumulative = true
        else delete nextQuery.cumulative
      }
      if (rollingInput) {
        const parsedRolling = Number(rollingInput.value)
        if (rollingInput.value && Number.isFinite(parsedRolling) && parsedRolling >= 2)
          nextQuery.rollingWindow = Math.floor(parsedRolling)
        else
          delete nextQuery.rollingWindow
      }
      payload.query = nextQuery
      if (unitSelect && (unitSelect.value === 'number' || unitSelect.value === 'currency' || unitSelect.value === 'percent')) {
        payload.unit = unitSelect.value
      }
      if (currencyInput && /^[A-Za-z]{3}$/.test(currencyInput.value.trim())) {
        payload.currency = currencyInput.value.trim().toUpperCase()
      }
      if (goalInput) {
        const rawGoal = goalInput.value.trim()
        const goalNum = Number(rawGoal)
        if (rawGoal !== '' && Number.isFinite(goalNum)) {
          const gLabel = goalLabelInput ? goalLabelInput.value.trim() : ''
          payload.goal = gLabel ? { value: goalNum, label: gLabel } : { value: goalNum }
        }
        else {
          payload.goal = null
        }
      }
    }

    say('Saving')
    rememberSelection(targetTile.dataset.id)

    post('/blocks/' + targetTile.dataset.id, payload).then((response) => {
      // stx-strict-ignore-next-line window.location
      if (response.ok) { markDraft(); window.location.reload(); return }
      return readErrorMessage(response, 'Could not save').then(say)
    }).catch(() => { say('Could not save') })
  }

  function saveBlock() {
    if (!selected) return
    saveBlockFor(selected)
  }

  if (measure) {
    measure.addEventListener('change', () => {
      const measured = split(measure.value)
      const nextModel = measured ? measured.model : ''
      const currentDim = dimension ? split(dimension.value) : null
      const currentDim2 = dimension2 ? split(dimension2.value) : null
      const currentTime = time ? split(time.value) : null
      const keepDim = currentDim && currentDim.model === nextModel ? dimension.value : ''
      const keepDim2 = currentDim2 && currentDim2.model === nextModel ? dimension2.value : ''
      const keepTime = currentTime && currentTime.model === nextModel ? time.value : ''
      populateDimensionsAndTime(nextModel, keepDim, keepTime, keepDim2)
      syncGrainField()
      saveBlock()
    })
  }

  ;[title, body, currencyInput, limitInput, rollingInput, goalInput, goalLabelInput].forEach((field) => {
    if (!field) return
    field.addEventListener('input', () => { panelDirty = true })
    // Save text inputs only when focus leaves the panel (or Enter on single-line input)
    // so tabbing/clicking from Title to Measure does not reload mid-interaction.
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && field.tagName !== 'TEXTAREA') {
        event.preventDefault()
        saveBlock()
      }
    })
    field.addEventListener('blur', (event) => {
      if (!panelDirty) return
      const nextFocus = event.relatedTarget
      if (panel && nextFocus && panel.contains(nextFocus)) return
      saveBlock()
    })
  })

  if (time) {
    time.addEventListener('change', () => {
      syncGrainField()
      saveBlock()
    })
  }

  ;[dimension, dimension2, grain, unitSelect, compareInput, sortSelect, otherInput, cumulativeInput].forEach((field) => {
    if (!field) return
    field.addEventListener('change', saveBlock)
  })

  if (saveBtn) {
    saveBtn.addEventListener('click', saveBlock)
  }

  // Warn before unloading when edits or layout saves are still in flight.
  window.addEventListener('beforeunload', (event) => {
    if (panelDirty || pending !== null) {
      event.preventDefault()
      event.returnValue = ''
    }
  })

  // Restore previously selected block after a save reload so the panel stays open.
  try {
    const savedId = sessionStorage.getItem('rhq:selectedBlock')
    if (savedId) {
      const match = tiles().find(t => t.dataset.id === savedId)
      if (match) {
        select(match)
        openPanel(match)
      }
      else {
        rememberSelection(null)
      }
    }
  }
  catch {}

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
      if (response.ok) { markDraft(); window.location.reload(); return }
      return readErrorMessage(response, 'Could not remove that').then(say)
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

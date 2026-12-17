// A custom element also handles a return to the homepage through the stx router.
class ReportPreview extends HTMLElement {
  connectedCallback() {
    if (customElements.get('stacks-line-chart')) return
    const load = () => {
      this.observer?.disconnect()
      import('/reportshq/charts.js').catch(() => {
        this.textContent = 'The sample charts could not load. See the dashboard screenshot below.'
      })
    }
    if (!('IntersectionObserver' in window)) return load()
    // The totals already render on the server. Avoid starting both charts
    // while the phone viewport only reaches the panel's top padding.
    const threshold = window.innerHeight < 200 ? 0 : 0.15
    this.observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= threshold)) load()
    }, { threshold })
    this.observer.observe(this)
  }

  disconnectedCallback() {
    this.observer?.disconnect()
  }
}

if (!customElements.get('report-preview'))
  customElements.define('report-preview', ReportPreview)

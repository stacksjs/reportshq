export interface BlogConfig {
  subdomain: string
  title: string
  description: string
  postsPerPage: number
  enableComments: boolean
  enableRss: boolean
  enableSitemap: boolean
  enableSearch: boolean
  /** Short title used in the blog layout nav; defaults to `title`. */
  siteTitle?: string
  /** Fallback post author when frontmatter has none. */
  author?: string
  /** Canonical site origin for feed/sitemap URLs when no request origin exists. */
  url?: string
  nav?: { text: string, link: string }[]
  /** Which modes the blog theme toggle offers. */
  themes?: ('colored' | 'light' | 'dark')[]
  defaultTheme?: 'colored' | 'light' | 'dark'
  /** Raw HTML for the blog footer colophon line. */
  colophon?: string
  social: {
    twitter?: string
    github?: string
  }
  theme: {
    primaryColor: string
    logo?: string
  }
}

const config: BlogConfig = {
  subdomain: 'blog',
  title: 'ReportsHQ',
  description: 'Notes on self-hosted reporting for Stacks and Laravel applications.',
  postsPerPage: 10,
  enableComments: false,
  enableRss: true,
  enableSitemap: true,
  enableSearch: true,
  siteTitle: 'ReportsHQ',
  author: 'ReportsHQ',
  url: 'https://reportshq.org',
  nav: [
    { text: 'Pricing', link: '/pricing' },
    { text: 'Docs', link: '/docs' },
    { text: 'GitHub', link: 'https://github.com/stacksjs/reportshq' },
  ],
  themes: ['colored', 'light', 'dark'],
  defaultTheme: 'light',
  colophon: 'ReportsHQ · Self-hosted reporting · <a href="/blog/feed.xml">RSS</a>',
  social: {
    twitter: 'stacksjs',
    github: 'stacksjs/reportshq',
  },
  theme: {
    primaryColor: '#3a4fd0',
    logo: '/favicon.svg',
  },
}

export default config

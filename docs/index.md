---
layout: home
title: ReportsHQ Documentation
description: In-process reporting source for Stacks and Laravel. Release status, model allowlists, query APIs, and builder behavior.
hero:
  name: ReportsHQ
  text: Build reports from your models
  tagline: Choose which fields a report can query in Stacks or Laravel. Check release status before installing either package.
  image: /overview.svg
  actions:
    - theme: brand
      text: Check releases
      link: /quickstart
    - theme: alt
      text: Stacks package
      link: /stacks
---

## Design a report

<!-- Icons from Hugeicons via Iconify (MIT) -->
<div class="guides">
  <a href="/concepts">
    <svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="12" cy="5" rx="8" ry="3"/><path stroke-linecap="round" d="M7 10.842c.602.18 1.274.33 2 .44"/><path d="M20 12c0 1.657-3.582 3-8 3s-8-1.343-8-3"/><path stroke-linecap="round" d="M7 17.842c.602.18 1.274.33 2 .44"/><path d="M20 5v14c0 1.657-3.582 3-8 3s-8-1.343-8-3V5"/></g></svg>
    <strong>Reporting concepts</strong>
    <span>Learn how measures, dimensions and query limits fit together.</span>
  </a>
  <a href="/configuration">
    <svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" d="m21.318 7.141l-.494-.856c-.373-.648-.56-.972-.878-1.101c-.317-.13-.676-.027-1.395.176l-1.22.344c-.459.106-.94.046-1.358-.17l-.337-.194a2 2 0 0 1-.788-.967l-.334-.998c-.22-.66-.33-.99-.591-1.178c-.261-.19-.609-.19-1.303-.19h-1.115c-.694 0-1.041 0-1.303.19c-.261.188-.37.518-.59 1.178l-.334.998a2 2 0 0 1-.789.967l-.337.195c-.418.215-.9.275-1.358.17l-1.22-.345c-.719-.203-1.078-.305-1.395-.176c-.318.129-.505.453-.878 1.1l-.493.857c-.35.608-.525.911-.491 1.234c.034.324.268.584.736 1.105l1.031 1.153c.252.319.431.875.431 1.375s-.179 1.056-.43 1.375l-1.032 1.152c-.468.521-.702.782-.736 1.105s.14.627.49 1.234l.494.857c.373.647.56.971.878 1.1s.676.028 1.395-.176l1.22-.344a2 2 0 0 1 1.359.17l.336.194c.36.23.636.57.788.968l.334.997c.22.66.33.99.591 1.18c.262.188.609.188 1.303.188h1.115c.694 0 1.042 0 1.303-.189s.371-.519.59-1.179l.335-.997c.152-.399.428-.738.788-.968l.336-.194c.42-.215.9-.276 1.36-.17l1.22.344c.718.204 1.077.306 1.394.177c.318-.13.505-.454.878-1.101l.493-.857c.35-.607.525-.91.491-1.234s-.268-.584-.736-1.105l-1.031-1.152c-.252-.32-.431-.875-.431-1.375s.179-1.056.43-1.375l1.032-1.153c.468-.52.702-.781.736-1.105s-.14-.626-.49-1.234Z"/><path d="M15.52 12a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0Z"/></g></svg>
    <strong>Configure models</strong>
    <span>Allow only the models and columns a report needs.</span>
  </a>
  <a href="/builder">
    <svg aria-hidden="true" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15 21V6c0-.932 0-1.398-.152-1.765a2 2 0 0 0-1.083-1.083C13.398 3 12.932 3 12 3s-1.398 0-1.765.152a2 2 0 0 0-1.083 1.083C9 4.602 9 5.068 9 6v15zm2-13h-2v13h2c1.886 0 2.828 0 3.414-.586S21 18.886 21 17v-5c0-1.886 0-2.828-.586-3.414S18.886 8 17 8m-8 5H7c-1.886 0-2.828 0-3.414.586S3 15.114 3 17s0 2.828.586 3.414S5.114 21 7 21h2z"/></svg>
    <strong>Report builder</strong>
    <span>Turn a query into a chart or table.</span>
  </a>
  <a href="/api">
    <svg aria-hidden="true" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="m16 7l3.066 2.643C20.356 10.754 21 11.31 21 12s-.645 1.246-1.934 2.357L16 17M8 7L4.934 9.643C3.644 10.754 3 11.31 3 12s.645 1.246 1.934 2.357L8 17"/></svg>
    <strong>Query API</strong>
    <span>Inspect the JSON behind each block and diagnose refusals.</span>
  </a>
  <a href="/sharing">
    <svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M9.396 4.5H8.354c-2.946 0-4.42 0-5.335.879c-.915.878-.915 2.293-.915 5.121v4c0 2.828 0 4.243.915 5.121c.916.879 2.389.879 5.335.879h4.207c2.946 0 4.42 0 5.334-.879c.593-.569.802-1.363.876-2.621"/><path d="M16.167 7V3.854c0-.196.165-.354.368-.354c.098 0 .191.037.26.104l4.732 4.542c.236.227.369.534.369.854s-.133.627-.369.854l-4.732 4.542a.38.38 0 0 1-.26.104a.36.36 0 0 1-.368-.354V11h-3.051c-4.241 0-5.803 3.5-5.803 3.5V12c0-2.761 2.331-5 5.208-5z"/></g></svg>
    <strong>Share a report</strong>
    <span>Create a revocable link in the Laravel source.</span>
  </a>
  <a href="/schedules-exports">
    <svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l2 2"/></g></svg>
    <strong>Schedules and exports</strong>
    <span>Get report data as a file or by email.</span>
  </a>
</div>

## Release status

The Stacks and Laravel reporting rewrites are available in source only. They run on the application database connection outside ORM scopes. Review the [quickstart](/quickstart) before installing.

## All guides

| You want to | Read |
|---|---|
| Check release status and preview the current source | [Quickstart](/quickstart) |
| Understand measures, dimensions and refusals | [Reporting concepts](/concepts) |
| Integrate the Stacks source after release | [Stacks package](/stacks) |
| Integrate the Laravel source after release | [Laravel package](/laravel) |
| Review every integration setting | [Configuration](/configuration) |
| Read the JSON the charts consume | [Query API](/api) |
| Build a report of your own | [Report builder](/builder) |
| Send a report to somebody outside | [Sharing](/sharing) |
| Get the numbers as a file or an email | [Schedules and exports](/schedules-exports) |
| Know what a licence covers | [Limits](/limits) |
| Run it on your own machines | [Self-hosting](/self-hosting) |
| Diagnose a report or deployment | [Troubleshooting](/troubleshooting) |

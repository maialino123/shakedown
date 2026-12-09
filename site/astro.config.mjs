import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
  site: 'https://maialino123.github.io',
  base: '/shakedown',
  integrations: [
    starlight({
      title: 'Shakedown',
      description: 'Evidence-first product QA for coding agents.',
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/maialino123/shakedown' }],
      sidebar: [
        { label: 'Get started', items: [{ autogenerate: { directory: 'get-started' } }] },
        { label: 'Concepts', items: [{ autogenerate: { directory: 'concepts' } }] },
        { label: 'Guides', items: [{ autogenerate: { directory: 'guides' } }] },
        { label: 'Showcase', items: [{ autogenerate: { directory: 'showcase' } }] },
        { label: 'Reference', items: [{ autogenerate: { directory: 'reference' } }] },
        { label: 'Troubleshooting', items: [{ autogenerate: { directory: 'troubleshooting' } }] },
      ],
    }),
  ],
});

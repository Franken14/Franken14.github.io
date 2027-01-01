import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const projects = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    category: z.string(),
    order: z.number(),
    summary: z.string(),
    repoUrl: z.string().url(),
    stack: z.array(z.string()),
    metrics: z.array(
      z.object({
        value: z.string(),
        label: z.string(),
      })
    ),
    highlights: z.array(z.string()),
    simulator: z.enum(['rate-limiter', 'runbook-triage']),
  }),
});

export const collections = { projects };

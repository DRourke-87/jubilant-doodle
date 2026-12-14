// Optional AI assistance (Claude). Used to classify senders / payees that are
// not in the built-in directory, and to draft notification letters.
// Enabled only when ANTHROPIC_API_KEY is set AND the user turns it on in Settings,
// because it sends sender domains, email subjects or payee names to Anthropic.
import Anthropic from '@anthropic-ai/sdk';
import { getSetting } from './db.js';
import { CATEGORIES, PRIORITIES } from './catalog.js';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
let client = null;

export function aiAvailable() { return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN); }
export function aiEnabled() { return aiAvailable() && getSetting('aiEnabled', false) === true; }

function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

async function ask({ system, prompt, schema, maxTokens = 8000 }) {
  const response = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
    system,
    messages: [{ role: 'user', content: prompt }],
  });
  if (response.stop_reason === 'refusal') throw new Error('The AI declined this request.');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return schema ? JSON.parse(text) : text;
}

const CLASSIFY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['results'],
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'is_account', 'name', 'category', 'priority', 'reason'],
        properties: {
          id: { type: 'string' },
          is_account: { type: 'boolean' },
          name: { type: 'string' },
          category: { type: 'string', enum: Object.keys(CATEGORIES) },
          priority: { type: 'string', enum: PRIORITIES },
          reason: { type: 'string' },
        },
      },
    },
  },
};

/**
 * candidates: [{ id, label, samples: [string], count }]
 * Returns Map id -> { is_account, name, category, priority, reason }
 */
export async function classifyCandidates(candidates, kind, country = 'UK') {
  const out = new Map();
  if (!aiEnabled() || !candidates.length) return out;
  const system = `You help someone who recently married update their name with every organisation that holds an account in their name (${country}).
You will receive ${kind === 'email' ? 'email sender domains with sample subject lines' : 'bank transaction payees with sample descriptions'}.
For each, decide whether it indicates an ongoing account, policy, membership, contract or registration held in the person's name that would need a name update (is_account=true),
versus one-off purchases, newsletters, marketing, notifications from friends, or services where a name change is irrelevant (is_account=false).
Give the organisation's common name, a category, and a priority: critical (bank, ID, legal requirement), high (money, insurance, pensions, government, employer),
medium (utilities, phone, regular contracts), low (shopping, loyalty, subscriptions, social). Keep reason under 15 words.`;
  for (let i = 0; i < candidates.length; i += 40) {
    const batch = candidates.slice(i, i + 40);
    const prompt = JSON.stringify(batch.map((c) => ({ id: c.id, [kind === 'email' ? 'sender_domain' : 'payee']: c.label, occurrences: c.count, samples: c.samples.slice(0, 5) })));
    try {
      const data = await ask({ system, prompt, schema: CLASSIFY_SCHEMA });
      for (const r of data.results || []) out.set(r.id, r);
    } catch (e) {
      console.warn('[ai] classification failed:', e.message);
      break;
    }
  }
  return out;
}

export async function draftLetter(task, profile, mode = 'email') {
  const system = 'You write short, polite, clear notifications that a customer has changed their surname after marriage. Never invent account numbers, addresses or facts; use [square bracket placeholders] for anything not provided. Plain text only.';
  const prompt = `Write a ${mode === 'email' ? 'short email (include a Subject: line first)' : 'formal letter'} to ${task.org || task.title}.
Previous name: ${profile.oldName || '[previous name]'}
New name: ${profile.newName || '[new name]'}
Date of marriage: ${profile.marriageDate || '[date of marriage]'}
Address: ${profile.address || '[address]'}
Account/reference: ${task.reference || '[account or reference number]'}
Context about this organisation's process: ${task.how || 'n/a'}
Ask them to update their records, issue any new cards/documents in the new name, and confirm once done. Mention a copy of the marriage certificate is enclosed/attached.`;
  return ask({ system, prompt, maxTokens: 4000 });
}

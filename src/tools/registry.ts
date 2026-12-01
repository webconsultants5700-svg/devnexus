import {
  Braces,
  Database,
  FileDiff,
  KeyRound,
  Regex,
  Send,
  type LucideIcon,
} from 'lucide-react'

export type Tool = {
  id: string
  label: string
  group: string
  icon: LucideIcon
  description: string
  capabilities: string[]
}

export const TOOLS: Tool[] = [
  {
    id: 'json-studio',
    label: 'JSON Studio',
    group: 'Data',
    icon: Braces,
    description:
      'Format, validate, minify and compare JSON documents with precise error locations.',
    capabilities: [
      'Format with configurable indentation',
      'Validate and report the exact line and column of a syntax error',
      'Minify for compact payloads',
      'Side-by-side structural comparison of two documents',
    ],
  },
  {
    id: 'jwt-inspector',
    label: 'JWT Inspector',
    group: 'Data',
    icon: KeyRound,
    description:
      'Decode JSON Web Tokens locally and inspect every claim without ever transmitting the token.',
    capabilities: [
      'Decode header and payload segments',
      'Human-readable expiry with live countdown and expired state',
      'Registered-claim explanations (iss, aud, exp, nbf, iat, scope)',
      'Signature verification happens only if you paste a key — never sent anywhere',
    ],
  },
  {
    id: 'api-playground',
    label: 'API Playground',
    group: 'Network',
    icon: Send,
    description:
      'Send GET, POST, PUT and DELETE requests with custom headers and a readable response viewer.',
    capabilities: [
      'Method, URL, headers and body editor',
      'Status code, timing and response size',
      'Pretty-printed JSON or raw body toggle',
      'Response headers table and request history',
    ],
  },
  {
    id: 'regex-lab',
    label: 'Regex Lab',
    group: 'Text',
    icon: Regex,
    description:
      'Test regular expressions against sample text with live match highlighting and capture groups.',
    capabilities: [
      'Live highlighting as you type',
      'Match list with index positions',
      'Named and numbered capture group breakdown',
      'Flags toggles and common-pattern presets',
    ],
  },
  {
    id: 'code-diff',
    label: 'Code Diff',
    group: 'Text',
    icon: FileDiff,
    description:
      'Compare two snippets line by line with added, removed and changed lines highlighted.',
    capabilities: [
      'Line-level diff with unified and split views',
      'Added and removed line counts',
      'Ignore-whitespace option',
      'Copy the diff output as unified patch text',
    ],
  },
  {
    id: 'sql-formatter',
    label: 'SQL Formatter',
    group: 'Text',
    icon: Database,
    description:
      'Format and beautify SQL queries with consistent keyword casing and indentation.',
    capabilities: [
      'Keyword uppercasing and clause-per-line layout',
      'Configurable indent width and dialect',
      'Minify back to a single line',
      'Copy formatted output',
    ],
  },
]

/** Module-level constant: stable identity for the router effect. */
export const TOOL_IDS: readonly string[] = TOOLS.map((tool) => tool.id)

export const GROUP_ORDER: readonly string[] = ['Data', 'Network', 'Text']

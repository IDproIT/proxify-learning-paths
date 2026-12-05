import type { SkillGraph } from "./graph.js";
import type { Profile } from "./profile.js";
import type { Skill } from "./skills.js";

/** Hours assumed in a study day when converting estimates to days. */
export const HOURS_PER_DAY = 4;

/** Lowest estimate after a level-based reduction. */
export const MIN_HOURS = 4;

/** Base hours by graph depth: root, one edge, two or more edges. */
export const BASE_HOURS = { root: 16, mid: 10, leaf: 8 } as const;

/**
 * Optional multipliers applied to the depth-based base hours *before* the
 * level reduction and the 4-hour floor. Skills not listed have weight 1, so
 * their existing depth+level estimates do not change.
 *
 * These are heuristic weights for skills that typically take longer than their
 * graph depth alone suggests (broad cloud platforms, heavyweight languages,
 * ML). They are not measured learner data. Rust is not in `skills.json`, so
 * it has no entry.
 */
export const SKILL_EFFORT_OVERRIDES: Readonly<Record<string, number>> = {
  "Machine Learning": 2,
  "AI Engineering": 1.75,
  Kubernetes: 1.75,
  "Data Engineering": 1.5,
  Terraform: 1.5,
  AWS: 1.5,
  Azure: 1.5,
  "Google Cloud": 1.5,
  "C++": 1.5,
  "React Native": 1.25,
  Flutter: 1.25,
  Android: 1.25,
  iOS: 1.25,
};

/** Weight for a skill's base hours; 1 when there is no override. */
export function skillEffortWeight(skillName: string): number {
  return SKILL_EFFORT_OVERRIDES[skillName] ?? 1;
}

/**
 * Official documentation URLs for skills we can name with confidence.
 * Anything not in this list is left empty rather than guessed.
 */
export const OFFICIAL_DOCS: Readonly<Record<string, string>> = {
  JavaScript: "https://developer.mozilla.org/en-US/docs/Web/JavaScript",
  TypeScript: "https://www.typescriptlang.org/docs/",
  "Node.js": "https://nodejs.org/docs/latest/api/",
  "React.js": "https://react.dev/learn",
  "React Native": "https://reactnative.dev/docs/getting-started",
  "Next.js": "https://nextjs.org/docs",
  "Vue.js": "https://vuejs.org/guide/introduction.html",
  Angular: "https://angular.dev/overview",
  "Express.js": "https://expressjs.com/",
  "Nest.js": "https://docs.nestjs.com/",
  Jest: "https://jestjs.io/docs/getting-started",
  Cypress: "https://docs.cypress.io/",
  Playwright: "https://playwright.dev/docs/intro",
  Python: "https://docs.python.org/3/",
  Django: "https://docs.djangoproject.com/",
  Flask: "https://flask.palletsprojects.com/",
  FastAPI: "https://fastapi.tiangolo.com/",
  PostgreSQL: "https://www.postgresql.org/docs/current/",
  MySQL: "https://dev.mysql.com/doc/",
  MongoDB: "https://www.mongodb.com/docs/",
  Redis: "https://redis.io/docs/",
  SQLite: "https://www.sqlite.org/docs.html",
  Docker: "https://docs.docker.com/",
  Kubernetes: "https://kubernetes.io/docs/home/",
  Terraform: "https://developer.hashicorp.com/terraform/docs",
  Git: "https://git-scm.com/doc",
  "GitHub Actions": "https://docs.github.com/en/actions",
  HTML: "https://developer.mozilla.org/en-US/docs/Web/HTML",
  CSS: "https://developer.mozilla.org/en-US/docs/Web/CSS",
  PHP: "https://www.php.net/docs.php",
  Laravel: "https://laravel.com/docs",
  Java: "https://docs.oracle.com/en/java/",
  "Spring Boot": "https://docs.spring.io/spring-boot/",
  "C#": "https://learn.microsoft.com/dotnet/csharp/",
  ".NET": "https://learn.microsoft.com/dotnet/",
  ".NET Core": "https://learn.microsoft.com/dotnet/core/",
  Golang: "https://go.dev/doc/",
  Kotlin: "https://kotlinlang.org/docs/home.html",
  Flutter: "https://docs.flutter.dev/",
  Dart: "https://dart.dev/guides",
  GraphQL: "https://graphql.org/learn/",
  Tailwind: "https://tailwindcss.com/docs",
  Vite: "https://vite.dev/guide/",
  Pandas: "https://pandas.pydata.org/docs/",
  NumPy: "https://numpy.org/doc/",
  Selenium: "https://www.selenium.dev/documentation/",
  AWS: "https://docs.aws.amazon.com/",
  Azure: "https://learn.microsoft.com/azure/",
  "Google Cloud": "https://cloud.google.com/docs",
  // Additional official docs, each checked with curl (-sI, follow redirects, 200;
  // GET used only when HEAD was not 200). No invented URLs. Jira's /docs/ path
  // 404s; the product support root returns 200.
  Jira: "https://support.atlassian.com/jira-software-cloud/",
  Jenkins: "https://www.jenkins.io/doc/",
  Bootstrap: "https://getbootstrap.com/docs/",
  Postman: "https://learning.postman.com/docs/introduction/overview/",
  Firebase: "https://firebase.google.com/docs",
  Figma: "https://help.figma.com/",
  Oracle: "https://docs.oracle.com/en/",
  "C++": "https://isocpp.org/",
  Android: "https://developer.android.com/docs",
  "Microsoft Power Platform": "https://learn.microsoft.com/power-platform/",
  RabbitMQ: "https://www.rabbitmq.com/docs",
  "Azure DevOps": "https://learn.microsoft.com/azure/devops/",
  jQuery: "https://api.jquery.com/",
  MSSQL: "https://learn.microsoft.com/sql/sql-server/",
  Grafana: "https://grafana.com/docs/",
  Scrum: "https://www.scrum.org/resources/scrum-guide",
  WordPress: "https://developer.wordpress.org/",
  "Claude Code": "https://code.claude.com/docs/en/overview",
  Bash: "https://www.gnu.org/software/bash/manual/",
  iOS: "https://developer.apple.com/documentation/",
  "AWS S3": "https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html",
  "Microsoft Power BI": "https://learn.microsoft.com/power-bi/",
  LangChain: "https://docs.langchain.com/",
  "AWS Lambda": "https://docs.aws.amazon.com/lambda/latest/dg/welcome.html",
  GitLab: "https://docs.gitlab.com/",
  "MS 365": "https://learn.microsoft.com/microsoft-365/",
  JWT: "https://www.rfc-editor.org/rfc/rfc7519",
  JSON: "https://www.json.org/json-en.html",
  "OpenAI API": "https://platform.openai.com/docs",
  "GitHub Copilot": "https://docs.github.com/en/copilot",
  Tableau: "https://help.tableau.com/",
};

export interface RelatedLevel {
  readonly level: number;
  readonly via: string;
}

export interface EffortEstimate {
  readonly baseHours: number;
  readonly hours: number;
  readonly days: number;
  readonly hoursPerDay: number;
  readonly related?: RelatedLevel;
  /** Multiplier applied to baseHours when the skill has an override; omitted when 1. */
  readonly weight?: number;
}

export function baseHoursForDepth(depth: number): number {
  if (depth <= 0) return BASE_HOURS.root;
  if (depth === 1) return BASE_HOURS.mid;
  return BASE_HOURS.leaf;
}

/** Level 1 keeps the base; each step above that cuts 15%, down to 40% at level 5. */
export function levelMultiplier(level: number): number {
  return 1 - (level - 1) * 0.15;
}

export function hoursToDays(hours: number, hoursPerDay = HOURS_PER_DAY): number {
  return Math.round((hours / hoursPerDay) * 10) / 10;
}

/**
 * Closest profile level that should influence a skill: the skill itself, then
 * its parent, then further ancestors. Skills without a stored level are skipped.
 */
export function relatedLevel(
  graph: SkillGraph,
  skill: Skill,
  profile: Profile | undefined,
): RelatedLevel | undefined {
  if (!profile) return undefined;
  const levels = new Map<string, number>();
  for (const entry of profile.skills) {
    if (entry.level !== undefined) levels.set(entry.name.toLowerCase(), entry.level);
  }
  const chain = [skill, ...graph.prerequisites(skill).slice().reverse()];
  for (const candidate of chain) {
    const level = levels.get(candidate.name.toLowerCase());
    if (level !== undefined) return { level, via: candidate.name };
  }
  return undefined;
}

export function estimateEffort(
  graph: SkillGraph,
  skill: Skill,
  profile?: Profile,
): EffortEstimate {
  const baseHours = baseHoursForDepth(graph.depth(skill));
  const weight = skillEffortWeight(skill.name);
  const weightedBase = Math.round(baseHours * weight);
  const related = relatedLevel(graph, skill, profile);
  const hours = related
    ? Math.max(MIN_HOURS, Math.round(weightedBase * levelMultiplier(related.level)))
    : Math.max(MIN_HOURS, weightedBase);
  return {
    baseHours,
    hours,
    days: hoursToDays(hours),
    hoursPerDay: HOURS_PER_DAY,
    related,
    ...(weight !== 1 ? { weight } : {}),
  };
}

export function officialDocs(skillName: string): string | undefined {
  return OFFICIAL_DOCS[skillName];
}

export function describeStep(
  graph: SkillGraph,
  skill: Skill,
  serves: readonly Skill[],
  related?: RelatedLevel,
  weight = 1,
): string {
  const parent = graph.parentOf(skill);
  const parts: string[] = [];
  parts.push(parent ? `Learn ${skill.name}, building on ${parent.name}.` : `Learn ${skill.name}, a foundation skill.`);
  if (serves.length > 0) {
    parts.push(`Needed for ${serves.map((s) => s.name).join(", ")}.`);
  }
  if (weight !== 1) {
    parts.push(`Estimate raised because ${skill.name} is a heavier skill (×${weight}).`);
  }
  if (related) {
    parts.push(`Estimate reduced because your ${related.via} is level ${related.level}.`);
  }
  return parts.join(" ");
}

export function formatDuration(hours: number, hoursPerDay = HOURS_PER_DAY): string {
  const days = hoursToDays(hours, hoursPerDay);
  const hourLabel = hours === 1 ? "hour" : "hours";
  const dayLabel = days === 1 ? "day" : "days";
  return `${hours} ${hourLabel}  (~${days} ${dayLabel} at ${hoursPerDay} h/day)`;
}

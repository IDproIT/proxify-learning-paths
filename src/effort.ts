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
 * Official documentation URLs for skills we can name with confidence.
 * Anything not in this list is left empty for the agent feature to fill.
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
  const related = relatedLevel(graph, skill, profile);
  const hours = related
    ? Math.max(MIN_HOURS, Math.round(baseHours * levelMultiplier(related.level)))
    : baseHours;
  return {
    baseHours,
    hours,
    days: hoursToDays(hours),
    hoursPerDay: HOURS_PER_DAY,
    related,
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
): string {
  const parent = graph.parentOf(skill);
  const parts: string[] = [];
  parts.push(parent ? `Learn ${skill.name}, building on ${parent.name}.` : `Learn ${skill.name}, a foundation skill.`);
  if (serves.length > 0) {
    parts.push(`Needed for ${serves.map((s) => s.name).join(", ")}.`);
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
